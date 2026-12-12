# Design: REQ-83 Show accepted replacement players in the play pop-up

Status: draft   Risk: high   Requirement: #83

## 0. Amendment (2026-12-10): replacement players who are not in the team
Requested by the owner in `/fix` comments on PR #97; written into issue #83 as AC-6 (amended) and AC-9 to AC-12. Where this section differs from the text below, this section applies (it supersedes the AC-6 rule "neither owner nor member sees nothing", and the single-migration SQL sketch in section 5).

- Someone who is not in the team and holds a replacement place sees that one play (team and date): in their Play calendar, with its team players and its replacements. No other date of that team.
- One migration, `supabase/migrations/20261220000000_req83_replacement_players.sql`:
  - private helper `holds_replacement_place(p_team, p_play_date)` (not callable by clients);
  - `play_replacements` and `play_player_names` answer team members or the holder for that date; `play_player_names` gains an optional `p_play_date`;
  - `my_plays` also returns held plays and gains `as_replacement`.
- App: `my_plays` rows with `as_replacement` make the pop-up send the date with `play_player_names` and hide "Call for replacement".
- Exposure: display names of the team's players go to a non-member only for a play they hold a place in. For upcoming plays `my_replacement_offers` (REQ-82) already shows them the same names; past plays are new.

## 1. Context and goal
The play pop-up lists the team players. It must also list, after them, everyone who holds a place in a replacement offer for that play, as "(R)" + display name (AC-1..AC-5). Only the owner and members of the team may read this, decided on the server (AC-6). A failed load of replacements must not hide the team players (AC-7). "(R)" is read as "replacement" (AC-8).

## 2. Options considered
| Option | Pros | Cons |
|---|---|---|
| A (chosen) New `security definer` function `play_replacements(p_team, p_play_date)` returning display names only; no table or policy change | Same pattern as `play_player_names` (REQ-73); returns no ids; applications stay unreadable to others; additive; own request so its failure is independent (AC-7) | One more request when the pop-up opens |
| B Add an RLS select policy on `replacement_offer_applications` for team members, and join in the client | No new function | Exposes user ids and `created_at` to the client; breaks "other people cannot read applications"; client builds queries (against CLAUDE.md) |

## 3. Decision
Option A. The function checks `is_team_member(p_team)` (owner or member) and otherwise returns an empty set, so a team's existence is not revealed (AC-6). It returns `name text` only. A person who holds places in several offers of the same play appears once. Taken-back applications are deleted rows, so they never appear (AC-4). No date or "active" filter beyond the play date, so past plays behave like future ones (AC-5). If no one holds a place, the result is empty and the UI shows nothing (AC-2). No count is returned or shown.

## 4. App changes
- Screens / routes / navigation: no new screen. `PlayPlayersModal` gets a replacements section in the same list, after the team players. "Close" and the offer form are unchanged.
- Components, hooks, services:
  - `app/src/services/plays.ts`: add `listPlayReplacements(teamId, date): Promise<{ ok: true; names: string[] } | { ok: false }>` calling `rpc('play_replacements', { p_team, p_play_date })`; same error handling as `listPlayNames`.
  - `app/src/hooks/usePlayReplacements.ts` (new, copy of the `usePlayPlayers` pattern, with `teamId` and `date`): state `loading | error | ready`, stale-response guard, `retry`.
  - `app/src/components/PlayPlayersModal.tsx`: call the new hook. Each replacement row is a `View` with `<Text accessibilityLabel="replacement">(R)</Text>` and `<Text>{name}</Text>`, wrapping like the existing `playerRow`. Rendered only when the team players are ready and replacements are ready and non-empty.
  - `app/src/constants/playTexts.ts`: `replacementMarker: '(R)'`, `replacementLabel: 'replacement'`, `replacementsError: 'Could not load the replacements. Please try again.'`.
- State handling: replacements load in parallel with the players. While loading, nothing extra is shown beyond the existing spinner. On error, a short alert text plus a "Try again" button for the replacements only; the players list stays visible and "Close" works (AC-7). Empty: nothing shown (AC-2). Offline: no mode; error message.

## 5. Data and backend (Supabase)
- Tables / columns: none new.
- SQL sketch (migration `supabase/migrations/20261220000000_req83_replacement_players.sql`):
```sql
create function public.play_replacements(p_team uuid, p_play_date date)
returns table (name text)
language plpgsql security definer set search_path = '' stable as $$
begin
  if (select auth.uid()) is null then raise exception 'not authenticated'; end if;
  if p_team is null or p_play_date is null then return; end if;
  if not public.is_team_member(p_team) then return; end if;
  return query
    select r.name from (
      select p.username as name, a.user_id, min(a.created_at) as first_at
      from public.replacement_offers o
      join public.replacement_offer_applications a on a.offer_id = o.id
      join public.profiles p on p.id = a.user_id
      where o.team_id = p_team and o.play_date = p_play_date
      group by a.user_id, p.username
    ) r
    order by r.first_at, lower(r.name);   -- first come, first listed
end $$;
revoke all on function public.play_replacements(uuid, date) from public, anon;
grant execute on function public.play_replacements(uuid, date) to authenticated;
```
- Row Level Security: no table changes. `replacement_offer_applications` keeps its only policy (select own row); no insert/update/delete policies. The function runs as definer, reads only inside the `is_team_member` guard, and exposes display names only (no ids, e-mail, charge or replaced player). Anonymous role has no execute right.
- Storage / auth impact: none.
- Migration plan: additive (one function), reversible. Applied by a human after REQ-82's migration.

## 6. Dependencies and permissions
- New packages: none.
- New app permissions: none.

## 7. Threats and mitigations
- Broken access control / information disclosure: outsiders calling the RPC with any team id get an empty set (membership check on the server); anon cannot execute. The result has no ids, so a name cannot be linked to an account or offer. Display names were already visible to the team in other contexts, but names of non-members are new: risk accepted at tier high, approved in the requirement.
- Injection: only typed parameters, no dynamic SQL; `search_path = ''` and schema-qualified names.
- Abuse: any registered user eligible for an offer can apply and become visible to a team; the applicant sees nothing new and can take the application back (until the play date). Owner confirmation/removal is out of scope (#87).
- Enumeration of team ids: empty result for non-members, same as `play_player_names`.

## 8. Test strategy hints (for the Test Designer)
- Screen tests of `PlayPlayersModal` with `services/plays` mocked (`listPlayNames`, `listPlayReplacements`): AC-1 (rows "(R)" + name after players), AC-2 (no "(R)", no "of N"), AC-3 (only name and marker rendered), AC-5 (a past date renders the same), AC-7 (replacements fail: players listed, message shown, Close works), AC-8 (an element with accessibility label "replacement" per entry).
- Service unit test: `listPlayReplacements` calls `rpc('play_replacements', { p_team, p_play_date })` and maps rows to names; error maps to `{ ok: false }`.
- AC-4 and AC-6 are enforced by the database; cover by reading the migration text in a unit test (function checks `is_team_member`, selects only `name`, grants only to `authenticated`) and by the manual three-account check in the requirement.

## 9. Rollout and rollback
Human applies the migration first, then the app is shipped. An app that runs before the migration shows the friendly replacements error (players still listed). Rollback: `drop function public.play_replacements(uuid, date);` and revert the app PR. No data is created or changed by this requirement, so nothing is lost.

## 10. Open questions
None
