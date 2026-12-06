# Design: REQ-39 Sort My Teams and expand a team to show its players

Status: draft   Risk: high   Requirement: #39

## 1. Context and goal
"My Teams" gets a fixed order (AC-1, AC-2), bold text for owned teams (AC-3) and rows that expand to the usernames of the team's players (AC-4 to AC-9). Players are loaded per team, only for members of that team, and only the username and the role are exposed (AC-7). No new table, no new dependency, no new permission.

## 2. Options considered
| Option | Pros | Cons |
|---|---|---|
| A (chosen) | New read-only `security definer` function `team_players(p_team)` returns `username` and `role` only, and only if the caller belongs to the team; loaded when a row is first expanded | User ids and e-mail never leave the server; the membership check is in one place; fits the failure-per-row requirement (AC-8); one small SQL function, no policy change |
| B | Embed `team_members(role, profiles(username))` in the list query | One request; but `team_members.user_id` references `auth.users`, not `profiles`, so there is no foreign key to embed; the rows would carry `user_id`; a failure would break the whole list (AC-8) |

## 3. Decision
Option A. `team_members` already has the select-for-members policy from REQ-33 and `profiles` is readable by logged-in members (REQ-5), so the data is already readable by members; the function adds a narrow, explicit read path that returns nothing but username and role, in display order (owner first, then players by username, case-insensitive). The list query is only extended with `created_at` and `owner_id` so the app can sort and mark owned teams. Sorting is a pure function in the app (testable without a database); the service maps `owner_id` to a boolean `isOwner` and does not pass the id on to the UI.

## 4. App changes
- Screens / routes / navigation: none new. `MyTeamsScreen` keeps its loading, error and empty states (REQ-33); only the rendering of ready teams changes.
- Components, hooks, services:
  - `app/src/lib/teamSort.ts` (new): `sortTeams(teams)`. Order: `year` desc, season (`summer` before `winter`), `weekday` asc, `startTime` asc (compare the "HH:MM:SS" string), then `createdAt` desc (AC-1, AC-2). Returns a new array, does not mutate.
  - `app/src/services/teams.ts`: `TeamSummary` gets `isOwner: boolean` and `createdAt: string`. `listMyTeams` selects also `created_at, owner_id`, drops the `.order('created_at')` (or keeps it as harmless pre-sort), reads the current user id with `client().auth.getSession()` (local session, no extra network call), sets `isOwner = row.owner_id === uid` and returns `sortTeams(...)`. The owner id is not kept in `TeamSummary`. New `listTeamPlayers(teamId): Promise<{ ok: true; players: { username: string; isOwner: boolean }[] } | { ok: false }>` calling `rpc('team_players', { p_team: teamId })`; never throws; same `logDevError`.
  - `app/src/components/TeamListItem.tsx`: owns its own `expanded` state (default collapsed) and a players state `idle | loading | ready(list) | error`. The header row is a `Pressable` with `accessibilityRole="button"` and `accessibilityState={{ expanded }}`; its texts use bold when `team.isOwner` and normal weight otherwise (AC-3; the current mixed bold/normal pieces become one weight per row, as the requirement says the team's text is bold). The player count text stays. On the first expand it loads players; collapsing hides the list and keeps the loaded names for the next expand within the same visit; expanding another team does not touch this one (AC-5, AC-6). Because each row keeps its own state and rows unmount when the tab is not focused (`MyTeamsScreen` returns `null`) or the list reloads, all teams are collapsed again on return (AC-4, AC-9). Add `key={team.id}` as today.
  - `app/src/components/TeamPlayers.tsx` (new, small): renders the player list under the row: loading indicator, friendly error text with a "Try again" button (AC-8), or the names. The owner is bold and has the visible suffix "(owner)" and an accessibility label "<username>, owner" so the owner is not identified by bold alone. Names wrap; no fixed heights, so large text works.
  - `app/src/constants/teamTexts.ts`: add `players: { loadError: 'We could not load the players. Try again.', owner: 'owner', loading: 'Loading players' }`; reuse `tryAgain`.
- State handling: list loading/empty/error unchanged. Players: loading indicator in the row; error text plus "Try again" inside that row only, other rows keep working; "Try again" calls the same load for that team. Offline: same as error; nothing is cached across visits. A late answer after collapse or unmount is ignored (guard with a ref/mounted flag).

## 5. Data and backend (Supabase)
New migration `supabase/migrations/20261207000000_req39_team_players.sql` (additive, applied by a human):

```sql
-- REQ-39: usernames of one team's players, only for members of that team.
create function public.team_players(p_team uuid)
returns table (username text, role text)
language plpgsql security definer set search_path = '' stable as $$
begin
  if (select auth.uid()) is null then raise exception 'not authenticated'; end if;
  -- non-members get an empty result, so the existence of a team is not revealed
  if not public.is_team_member(p_team) then return; end if;
  return query
    select p.username, tm.role
    from public.team_members tm
    join public.profiles p on p.id = tm.user_id
    where tm.team_id = p_team
    order by (tm.role = 'owner') desc, lower(p.username);
end $$;
revoke all on function public.team_players(uuid) from public, anon;
grant execute on function public.team_players(uuid) to authenticated;
```

- Tables / columns: none new, none changed.
- Row Level Security: no table changes; `teams` and `team_members` keep RLS with select-for-members policies only and no insert/update/delete policy for clients (default deny). `team_players` is executable by `authenticated` only; membership is checked with the existing `is_team_member` (uses `auth.uid()`); it selects only `username` and `role`, never id, e-mail or phone. `profile_private` is not touched.
- Storage buckets: none. Auth impact: none; publishable key and the user session only, no service-role key.
- Migration plan: additive (one function), no data touched.

## 6. Dependencies and permissions
- New packages: none.
- New app permissions: none.

## 7. Threats and mitigations
- Broken access control: the function returns rows only if `is_team_member(p_team)`; a guessed team id of a foreign team returns nothing. No write path is added.
- Information disclosure: only username and role are returned; no ids in the payload (the UI cannot show them). `listMyTeams` receives `owner_id` only to compute `isOwner` and discards it. Note for the reviewer: all logged-in members can already read all usernames (`profiles` policy from REQ-5, and `search_members` from REQ-40), so what is newly protected is *who plays in which team*, which stays visible to that team's members only. Tightening the `profiles` policy is out of scope.
- Injection: single uuid parameter, parameterized RPC, no dynamic SQL.
- Abuse / denial of service: at most about 50 users; one small query per expand; names are loaded only on demand.
- Secrets/logging: dev logging only error code and message, never usernames.

## 8. Test strategy hints (for the Test Designer)
- Unit tests of `sortTeams` (pure): AC-1 (year desc, summer before winter, Monday first, earlier time first, each level decides only when the earlier ones tie), AC-2 (createdAt desc on full tie), no mutation of the input.
- Screen tests of `MyTeamsScreen` with `services/teams` mocked (`listMyTeams`, `listTeamPlayers`) and `expo-router` mocked as in the existing My Teams tests:
  - AC-3: owned team text has `fontWeight` bold, others do not; one list, no headings.
  - AC-4 and AC-9: no player names at first; after unmount/remount (or focus loss and return) with the list reloaded, all collapsed and `listTeamPlayers` called again on the next expand.
  - AC-5, AC-6: tap shows names, owner first and bold with the "owner" marker, others normal; other teams unchanged; second tap hides; two teams can be open together; the row button reports `expanded` through `accessibilityState`.
  - AC-7: only the usernames returned by the mock are shown (assert no id/e-mail texts); not-member teams are not part of the service result, so there is nothing to render.
  - AC-8: `listTeamPlayers` returns `{ ok: false }`: friendly text and "Try again" in that row, no technical text, other rows still expandable, "Try again" calls the service again and shows the names.
- Unit tests of `services/teams.ts` with a mocked Supabase client: `listMyTeams` marks `isOwner` from `owner_id` vs the session user, returns sorted teams, does not expose `owner_id`; `listTeamPlayers` calls `rpc('team_players', { p_team })`, maps rows to `{ username, isOwner }`, returns `ok:false` on error or exception. Update the REQ-33 test that checks "newest created first" (replaced AC-7).
- Not automatable: RLS and the function (membership check, only username/role), bold on real phones, screen-reader announcement. Human reviews the SQL before applying.

## 9. Rollout and rollback
Order: (1) human reviews and applies the migration, (2) merge and ship the app. If the app ships first, expanding a team shows the friendly "could not load players" message with "Try again"; sorting and bold already work.
Rollback: revert the app PR; optionally `drop function public.team_players(uuid);`. No data is created or changed by this requirement, so nothing needs undoing.

## 10. Open questions
None
