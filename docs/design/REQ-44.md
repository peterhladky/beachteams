# Design: REQ-44 Manage Teams: list owned teams, deactivate and reactivate

Status: draft   Risk: high   Requirement: #44

## 1. Context and goal
Owners get a "Manage Teams" button next to "Add Team" (AC-1) that opens a screen listing the teams they own, active and inactive (AC-2 to AC-4). The owner can deactivate (after confirmation, AC-5, AC-6) or reactivate (AC-7) a team; failures are shown and nothing changes (AC-8). Today `teams` has no write path for clients (REQ-33: no update policy), so a server-enforced owner-only write is the risky part.

## 2. Options considered
| Option | Pros | Cons |
|---|---|---|
| A (chosen) RPC `set_team_active(p_team, p_active)`, security definer, owner checked via `auth.uid()` | Same pattern as `create_team`; changes exactly one column, so nothing else can be altered; no new RLS update policy; app sends no owner/user id | One more SQL function |
| B Column grant `update (active)` + RLS update policy `owner_id = auth.uid()` | No function | Easy to widen by mistake later (a new column grant or policy exposes more); RLS update policies cannot limit columns on their own |

## 3. Decision
Option A. One new function flips `teams.active` for a team only if the caller is its owner. The list is a plain select on `teams` filtered to teams I own, without the `active` filter, reusing the existing select policy (members see their teams). No table or column is added.

## 4. App changes
- Routes: `app/src/app/manage-teams.tsx` (thin, renders `ManageTeamsScreen`); register `<Stack.Screen name="manage-teams" />` inside the logged-in `Stack.Protected` in `app/src/app/_layout.tsx`, next to `add-team`. Back from it returns to My Teams.
- `app/src/components/MyTeamsScreen.tsx`: add a "Manage Teams" button (`accessibilityRole="button"`, label = text) next to "Add Team" (same row, always visible, also with no teams) that calls `router.push('/manage-teams')`.
- `app/src/components/ManageTeamsScreen.tsx`: header, list of rows, empty message, error + "Try again". Each row shows season/year, place/court, weekday, time range using the existing `lib/teamFormat.ts` helpers, an "Inactive" text mark for inactive teams, and a `Switch` (role switch, label "Active: <season/year, place>") bound to the team's state.
- `app/src/hooks/useManageTeams.ts`: load via `listOwnedTeams()`, reload on focus (like `useMyTeams`), `retry`, and `setActive(id, value)`: on deactivate it first opens the confirmation (`Alert.alert('Deactivate this team?', undefined, [Cancel, Deactivate])`, nothing sent on Cancel); on reactivate it saves directly. The row changes only after the service reports success (pessimistic update), so a failure keeps the previous state; a per-row "saving" flag disables the switch to prevent double taps. A friendly save error (inline `accessibilityRole="alert"`) is shown and the owner can toggle again.
- `app/src/services/teams.ts`: add `OwnedTeam = TeamSummary fields + active: boolean`, `listOwnedTeams()` (selects `id, season, year, place, court, weekday, start_time, end_time, created_at, active`, `.eq('owner_id', <session user id>)`, ordered with `sortTeams` ordering plus active first-agnostic) and `setTeamActive(teamId, active)` returning `{ ok: true } | { ok: false }` and calling `supabase.rpc('set_team_active', { p_team: teamId, p_active: active })`. Only these two arguments are sent (AC-6). Dev logging as in the file, no values.
- `app/src/constants/teamTexts.ts`: add `manageTeams`, `inactive`, `manageEmpty`, `deactivateTitle`, `cancel`, `deactivate`, `manageSaveError`, `manageLoadError` (plain English, no technical details).
- State: loading (`ActivityIndicator` with label), empty (friendly text, AC-3), error + Try again (AC-4), offline = same as error; nothing shown as saved unless the server confirmed (AC-8).
- My Teams already filters `active = true`, so AC-6/AC-7 "listed / not listed on My Teams" works through the existing focus reload; no change in `listMyTeams`.

## 5. Data and backend (Supabase)
- Tables/columns: none new. New migration `supabase/migrations/<timestamp>_req44_set_team_active.sql` (additive):
```sql
create function public.set_team_active(p_team uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_rows int;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  update public.teams set active = p_active where id = p_team and owner_id = v_uid;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then raise exception 'not found or not owner'; end if;
end $$;
revoke all on function public.set_team_active(uuid, boolean) from public, anon;
grant execute on function public.set_team_active(uuid, boolean) to authenticated;
```
- RLS: unchanged. `teams`: select for members (`is_team_member(id)`), no client insert/update/delete policies (default deny stays). The function is the only update path and can only touch `active` of a team whose `owner_id = auth.uid()`; a non-owner gets an error, an unauthenticated caller cannot execute it. `anon` has no execute right. The owner is read from `auth.uid()`, never from a parameter.
- Idempotent: setting the same value again succeeds and changes nothing.
- Storage/auth: no impact.
- Migration plan: additive, one function; applied by a human after reviewing the SQL (manual check in the requirement).

## 6. Dependencies and permissions
- New packages: none (`Switch`, `Alert`, `Pressable` come from react-native; `expo-router` already installed).
- New app permissions: none.

## 7. Threats and mitigations
- Broken access control (main risk): a member or any logged-in user calling `set_team_active` for someone else's team id. Mitigation: owner check inside the function by `auth.uid()` in the same `update ... where`; no client-supplied owner id; execute revoked from `public`/`anon`; `search_path = ''`.
- Tampering with other columns: function updates `active` only; no direct update policy exists.
- Information disclosure: the list reads only teams I own via the existing select policy; no member or contact data is read. Error messages are generic; dev logs print code/message only.
- Abuse: an owner flipping the flag repeatedly only affects their own teams; accepted (friends community, up to 50 users). No notification in this requirement.
- Team ids are random UUIDs; probing returns the same generic error for "not found" and "not owner".

## 8. Test strategy hints (for the Test Designer)
- Screen tests (mock `../src/services/teams` or the Supabase client and `expo-router`): AC-1 (button on My Teams with and without teams, press navigates to `/manage-teams`), AC-2 (list owned only, "Inactive" text, formatted fields), AC-3, AC-4 (error + Try again reloads), AC-5 (mock `Alert.alert`; Cancel sends nothing), AC-6 (confirm sends `rpc('set_team_active', { p_team, p_active: false })` only, row marked, My Teams no longer lists it), AC-7 (no dialog, mark disappears), AC-8 (rejected/errored save keeps state, error shown, can retry).
- Unit tests: `listOwnedTeams` filter (owner id from session, no `active` filter) and `setTeamActive` result mapping for rpc error / thrown network error.
- The server rule cannot be tested in jest; it is the manual two-account check.

## 9. Rollout and rollback
- Ship: human reviews and applies the migration first, then the app update (app without the function would show the save error only; it never shows false success).
- Rollback: `drop function public.set_team_active(uuid, boolean);` and revert the PR. No data is changed by the migration. Teams already deactivated stay inactive (just no longer reachable from the UI until #42 or a re-release); to restore them the owner/maintainer sets `active = true` manually in the database.

## 10. Open questions
None
