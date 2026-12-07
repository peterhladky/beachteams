# Design: REQ-47 Remove members from a team via Edit team screen

Status: draft   Risk: high   Requirement: #47

## 1. Context and goal
The "Add members" screen from REQ-46 becomes "Edit team": Manage Teams rows get an "Edit team" button (AC-1), the screen lists current members with "Remove" for non-owners (AC-2), removal is confirmed (AC-3), only marked locally (AC-4), and sent together with additions in one Save (AC-5). Friendly errors keep state (AC-6, AC-7). The server enforces owner-only and "owner cannot be removed" (AC-8). Membership decides who sees a team, hence risk high.

## 2. Options considered
| Option | Pros | Cons |
|---|---|---|
| A (chosen) | One new owner-only RPC `update_team_members` does removals and additions in one transaction; one new owner-only read RPC `team_roster` returns ids; no table/policy change | Two new functions; add logic partly duplicates `add_team_members` |
| B | Call existing `add_team_members` plus a new `remove_team_members` | Two requests: Save can half-succeed, breaks AC-5 "same Save" and AC-6 "nobody is removed" on failure |
| C | DELETE policies on `team_members` / `team_external_players` for owners | Client builds the delete freely; owner row protection needs triggers; weaker than a function |

## 3. Decision
Option A. `team_roster(p_team)` (owner only) returns every member with a stable id and kind (`user` or `external`), name and an owner flag, no contact data. `update_team_members(p_team, p_add, p_remove_users, p_remove_external)` runs in one transaction: owner check via `is_team_owner`, owner row can never be removed, additions validated as in `add_team_members`, then deletes and inserts. Existing `add_team_members` stays (older installed apps keep working).

## 4. App changes
- Routes: keep the file `app/src/app/add-members.tsx` and path `/add-members` (no rename, smaller diff; only the visible title changes). Registered title in `_layout.tsx` (if screens are listed there) becomes "Edit team".
- `ManageTeamsScreen.tsx`: replace the "Add members" button by "Edit team", label `Edit team: <season>, <place>`, same navigation to `/add-members` with the team id; min height 48. The row's "Edit schedule" button/area stays untouched.
- `constants/teamTexts.ts`: `addMembersEntry` -> `Edit team`, `addMembersTitle` -> `Edit team`; new texts: current members heading, `Remove <name> from this team?` builder, confirm `Remove`, `Cancel` (exists), "marked for removal" hint, roster load error ("We could not load the members. Check your connection and try again."), save error text reused/adjusted (friendly, no technical detail).
- `services/teams.ts`: `getTeamRoster(teamId)` -> `rpc('team_roster', { p_team })` returning `{ ok: true; roster: RosterEntry[] } | { ok: false }` with `RosterEntry = { id: string; kind: 'user' | 'external'; name: string; isOwner: boolean }`; `updateTeamMembers(teamId, { add, removeUsers, removeExternal })` -> `rpc('update_team_members', { p_team, p_add, p_remove_users, p_remove_external })` returning `{ ok } `. Both catch exceptions; no technical text shown. Request carries ids only.
- `hooks/useAddMembers.ts` (extended, same file): adds `roster` load state (`loading | error | ready`, `retry`), `removed: RosterEntry[]` marked list, `markRemoved(id)`, `canSave = added.length > 0 || removed.length > 0`. `save` sends additions plus both removal id lists in one call, keeps all state on failure, `router.back()` on success, busy ref and unmount guard as today. Leaving without Save discards (state is local).
- `components/AddMembersScreen.tsx`: title "Edit team"; below it a "Members" section: loading indicator, error with "Try again" (no Remove buttons while error/loading, AC-7), or the list. Entries marked for removal are not shown among current members (AC-4) and may be listed in a small "Will be removed on Save" line with no undo (requirement states no undo). Each non-owner row has a "Remove" button with label `Remove <name>` (min 44 pt, wraps with large text). Press opens `Alert.alert('Remove <name> from this team?', undefined, [Cancel, Remove])` (same native-dialog approach as the deactivate confirmation from REQ-44; developer to follow that code). Below, the existing `MemberPicker` additions and Save (enabled per `canSave`).
- External players are listed by name only, a marker "external" (reuse `teamTexts.external.marker`); contact is never fetched by this screen.
- States: loading, error (friendly + Try again), empty cannot occur (owner is always listed), offline = error. After success My Teams already reloads on focus (`useMyTeams` uses `useFocusEffect`), so the reduced count shows; Manage Teams needs no count.

## 5. Data and backend (Supabase)
No new table, column or policy. `team_members`, `team_external_players` and `team_external_contacts` keep RLS with select-only policies; there is still no client insert/update/delete. New migration `supabase/migrations/20261212000000_req47_remove_team_members.sql`:

```sql
create function public.team_roster(p_team uuid)
returns table (id uuid, kind text, name text, is_owner boolean)
language plpgsql security definer set search_path = '' stable as $$
begin
  if (select auth.uid()) is null then raise exception 'not authenticated'; end if;
  if not public.is_team_owner(p_team) then raise exception 'not found or not owner'; end if;
  return query
    select tm.user_id, 'user'::text, p.username, (tm.role = 'owner')
      from public.team_members tm join public.profiles p on p.id = tm.user_id
      where tm.team_id = p_team
    union all
    select e.id, 'external'::text, e.name, false
      from public.team_external_players e where e.team_id = p_team
    order by 4 desc, 3;   -- owner first, then by name (developer to make the ordering case-insensitive)
end $$;

create function public.update_team_members(
  p_team uuid, p_add uuid[], p_remove_users uuid[], p_remove_external uuid[])
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_add uuid[]; v_rem_u uuid[]; v_rem_e uuid[];
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not public.is_team_owner(p_team) then raise exception 'not found or not owner'; end if;
  select coalesce(array_agg(distinct x), '{}') into v_add   from unnest(coalesce(p_add, '{}')) x where x is not null and x <> v_uid;
  select coalesce(array_agg(distinct x), '{}') into v_rem_u from unnest(coalesce(p_remove_users, '{}')) x where x is not null;
  select coalesce(array_agg(distinct x), '{}') into v_rem_e from unnest(coalesce(p_remove_external, '{}')) x where x is not null;
  if cardinality(v_add) + cardinality(v_rem_u) + cardinality(v_rem_e) = 0 then raise exception 'nothing to do'; end if;
  if cardinality(v_add) > 50 or cardinality(v_rem_u) > 50 or cardinality(v_rem_e) > 50 then raise exception 'too many'; end if;
  -- the owner can never be removed (by id or by role)
  if v_uid = any (v_rem_u)
     or exists (select 1 from public.team_members where team_id = p_team and role = 'owner' and user_id = any (v_rem_u)) then
    raise exception 'owner cannot be removed';
  end if;
  if v_add && v_rem_u then raise exception 'conflict'; end if;
  -- additions: same checks as add_team_members (confirmed accounts only)
  if (select count(*) from public.profiles p join auth.users u on u.id = p.id
      where p.id = any (v_add) and u.email_confirmed_at is not null) <> cardinality(v_add) then
    raise exception 'unknown member';
  end if;
  delete from public.team_members where team_id = p_team and role <> 'owner' and user_id = any (v_rem_u);
  delete from public.team_external_players where team_id = p_team and id = any (v_rem_e); -- contacts cascade
  insert into public.team_members (team_id, user_id, role)
    select p_team, m, 'player' from unnest(v_add) m on conflict (team_id, user_id) do nothing;
end $$;

-- for both: revoke all ... from public, anon; grant execute ... to authenticated;
-- Rollback: drop function public.update_team_members(uuid, uuid[], uuid[], uuid[]);
--           drop function public.team_roster(uuid);
```

- Who can do what: only the team owner (`is_team_owner`, owner from `auth.uid()`) can read the roster ids or change membership; non-owner and unknown team give the same generic error (no team enumeration, AC-8). The delete is scoped by `team_id = p_team`, so ids of another team's members/externals are ignored. `role <> 'owner'` makes owner deletion impossible even if the guard above were bypassed. Unknown or already-removed ids are ignored (idempotent retry after a failed response).
- Only the person's place in this team is deleted; profile, other teams and account are untouched. External players' contact rows go via existing `on delete cascade`.
- A removed app user loses `select` on the team immediately because RLS depends on `team_members`.
- Migration: additive (two functions), reversible, applied by a human after review.

## 6. Dependencies and permissions
- New packages: none (`Alert` is part of React Native).
- New app permissions: none.

## 7. Threats and mitigations
- Broken access control: non-owner removes or reads roster -> `is_team_owner` check inside both functions; no client DELETE policy; team and ids only in the request.
- Owner removal / lock-out -> blocked by id, by role and by `role <> 'owner'` in the delete.
- Cross-team tampering (ids of other teams' members) -> every delete is scoped to `p_team`.
- Information disclosure: roster returns ids and display names only, never e-mail, WhatsApp number or contact; generic errors.
- Abuse: owner can remove people without their consent or notification (accepted by the requirement); cap 50 per list. Removed user can be re-added via normal search.
- Injection: typed RPC arguments, `search_path = ''`, schema-qualified names. Secrets: none; publishable key only.
- Accidental data loss: confirmation plus Save gate; no change until Save.

## 8. Test strategy hints (for the Test Designer)
Mock `services/teams` (or `getSupabase().rpc`), `expo-router`, and spy on `Alert.alert`.
- Screen tests: AC-1 (Manage Teams rows: "Edit team" with season/place label, no "Add members", navigation to `/add-members` with the team id; C not shown because the list is owned-only), AC-2 (roster lists 3 names, Remove for user and external, none for owner; picker still works), AC-3 (alert text and buttons; Cancel changes nothing), AC-4 (confirm hides member, `updateTeamMembers` not called, Save enabled; Save disabled with nothing chosen/marked), AC-5 (rpc args exactly `{ p_team, p_add, p_remove_users, p_remove_external }`, `router.back`), AC-6 (friendly error, state kept, second Save retries), AC-7 (roster error with "Try again", no Remove buttons, retry loads).
- Replaced older tests: REQ-46 AC-1, AC-6, AC-9 and REQ-69 AC-6 as listed in the issue.
- AC-5 My Teams count: `useMyTeams` already refetches on focus; a unit test of that is enough.
- AC-8 is a manual migration review with two accounts, as stated in the issue.

## 9. Rollout and rollback
Order: a human reviews and applies the migration first, then merges the app PR (an app without the functions only shows friendly errors). Rollback: revert the app PR and drop the two functions; removed members stay removed (they can be re-added via search; external players removed are not recoverable, the owner must re-enter them). Older installed apps are unaffected (new functions only; `add_team_members` unchanged).

## 10. Open questions
None
