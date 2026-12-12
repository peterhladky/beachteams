# Design: REQ-74 Edit team data and members on one Edit team screen with one Save

Status: draft   Risk: high   Requirement: #74

## 1. Context and goal
Manage Teams rows open one "Edit team" screen (AC-1) without "Edit schedule" / "Edit team" buttons; the Active switch stays (AC-2). The screen shows season, year, place read-only (AC-3), lets the owner edit weekday, times, season dates and both charges plus the members (REQ-47/46), enables Save only after a change (AC-4), sends nothing before Save (AC-5), stores everything on one Save (AC-6), validates first (AC-7) and keeps entries on failure (AC-8). Today `teams` has no client write policy; the only team-data write is `update_team_schedule` (five columns, no charges). So the new risk is one more owner-only write path that also changes charges.

## 2. Options considered
| Option | Pros | Cons |
|---|---|---|
| A (chosen) | New owner-only RPC `update_team_details` (schedule + two charges); members saved by the existing `update_team_members`; app calls them one after the other | Same pattern as `update_team_schedule`; no policy/column grant; small migration | Partial failure possible (accepted by the owner) |
| B | One combined RPC for team data and members | All-or-nothing | Owner explicitly does not require it; bigger SQL, duplicates member logic, bigger PR |
| C | Column grant + UPDATE policy on `teams` | No function | RLS cannot limit columns; later grants widen it by mistake |

## 3. Decision
Option A. One additive function `update_team_details` re-validates input and updates exactly seven columns (weekday, start_time, end_time, season_start, season_end, total_charge, charge_per_person) where `owner_id = auth.uid()`. Season, year, place, court, `active`, `owner_id` cannot be changed through it (AC-3 server side). `update_team_schedule` stays untouched so already installed apps keep working; it becomes unused and may be dropped in a later cleanup. Members keep using `team_roster` / `update_team_members` unchanged.

Save order: (1) team data only if a team value changed, (2) members only if additions/removals exist. Stop at the first failure and show one error; entries stay. Retry repeats only what is not yet stored: the hook remembers that step 1 succeeded and that the "initial" values are now the saved values, so a second press does not resend the team data. Both steps are idempotent anyway (same values; unknown/already removed ids are ignored by `update_team_members`).

## 4. App changes
- Routes: keep `app/src/app/edit-team.tsx` (`/edit-team?id=`) as the one screen. Delete `app/src/app/add-members.tsx` and its `<Stack.Screen>` in `_layout.tsx` (nothing else links to it after the change). Title "Edit team".
- `components/ManageTeamsScreen.tsx`: remove the "Edit team" (add members) button; the `details` Pressable already opens `/edit-team` - change its label to `Edit team: <season>, <place>` (`teamTexts.editEntry`). The `Switch` stays separate, so toggling never navigates (AC-2). Rows are owned teams only (active and inactive).
- `lib/teamValidation.ts`: add `validateTeamEdit(values)` = `validateSchedule` + the two charge checks already in `validateTeam` (extract a tiny shared helper so Add Team and Edit team use the same texts). Type `TeamEditValues = ScheduleValues & { totalCharge: string; chargePerPerson: string }`. Charges may be empty (stored as null, like Add team); non-empty must be a non-negative amount with at most 2 decimals (`parseCharge`).
- `services/teams.ts`: `getOwnedTeam` also selects `total_charge, charge_per_person` and returns them as text in `EditableTeam.schedule` (rename the field to `values` or add `charges`; developer's choice, keep tests of the old shape in mind). Add `updateTeamDetails(teamId, values)` -> `rpc('update_team_details', { p_team, p_weekday, p_start_time, p_end_time, p_season_start, p_season_end, p_total_charge, p_charge_per_person })` with `parseCharge` (null when empty). Same `{ ok } | { ok:false }` style and `logDevError`. Remove `updateTeamSchedule` from the app (function stays in the DB).
- `hooks/useEditTeam.ts`: merge in the member state of `useAddMembers` (roster load/retry, `members`, `removed`, `add`, `remove`, `markRemoved`). Add `initial` values and `dirty = values differ from initial || members.length > 0 || removed.length > 0`; `canSave = dirty && !saving`. `save()`: set `submitted`, run `validateTeamEdit`, stop with nothing sent if errors (AC-7); else run the two steps above; on success `router.back()`; on failure set one `saveError`, keep everything (AC-8). Busy ref and unmount guard as today. Leaving without Save drops the local state, nothing is sent and there is no discard question (AC-5). Then delete `hooks/useAddMembers.ts` or reduce it to the members part if the hook gets too big (developer's choice; one hook per concern is fine, `useEditTeam` composes it).
- `components/EditTeamScreen.tsx`: read-only block (season/year, place+court as text, each with accessible label, no inputs; AC-3), weekday options, the four `DateTimeField`s, two charge `TextInput`s (decimal keypad, same labels/texts as `TeamForm`; reuse its field component if one exists, else a small local copy), then the "Members" section and `MemberPicker` moved from `AddMembersScreen.tsx` (extract into `components/TeamMembersEditor.tsx` to keep the screen readable), then error text and "Save" (disabled while `!canSave`, `accessibilityState.disabled`, min height 48). Delete `AddMembersScreen.tsx` once moved.
- `constants/teamTexts.ts`: remove unused edit-schedule/add-members entry texts; reuse existing error, save error and member texts (English only).
- States: loading spinner; load error with "Try again" (team load failure or roster failure: Save stays disabled and no Remove buttons while the roster is not loaded); empty cannot occur (owner always listed); offline = error. My Teams and Manage Teams already reload on focus, so new values show (AC-6).

## 5. Data and backend (Supabase)
- Tables / columns: none added.
- Function (sketch), migration `supabase/migrations/<timestamp>_req74_update_team_details.sql`:
```sql
create function public.update_team_details(
  p_team uuid, p_weekday smallint, p_start_time time, p_end_time time,
  p_season_start date, p_season_end date,
  p_total_charge numeric, p_charge_per_person numeric)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_rows int;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if p_weekday is null or p_weekday not between 1 and 7
     or p_start_time is null or p_end_time is null
     or p_season_start is null or p_season_end is null
     or p_end_time <= p_start_time or p_season_end < p_season_start
     or p_total_charge < 0 or p_charge_per_person < 0
     or p_total_charge >= 1000000 or p_charge_per_person >= 1000000 then
    raise exception 'invalid team data';
  end if;
  update public.teams
     set weekday = p_weekday, start_time = p_start_time, end_time = p_end_time,
         season_start = p_season_start, season_end = p_season_end,
         total_charge = p_total_charge, charge_per_person = p_charge_per_person
   where id = p_team and owner_id = v_uid;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then raise exception 'not found or not owner'; end if;
end $$;
revoke all on function public.update_team_details(uuid, smallint, time, time, date, date, numeric, numeric) from public, anon;
grant execute on function public.update_team_details(uuid, smallint, time, time, date, date, numeric, numeric) to authenticated;
-- Rollback: drop function public.update_team_details(uuid, smallint, time, time, date, date, numeric, numeric);
```
  (`numeric(8,2)` columns cap values below 1,000,000; null charges pass the checks and clear the value, as on Add team.)
- Row Level Security: no policy change. `teams` stays select-for-members only with no insert/update/delete policy (default deny); `team_members`, `team_external_players` unchanged. Only the owner (`owner_id = auth.uid()`, never a parameter) can write team data; only the owner (`is_team_owner`) can read the roster or change membership (REQ-47 functions); the owner row cannot be removed (REQ-47 server rule). Non-owner and unknown team give the same generic error.
- Storage / auth impact: none.
- Migration plan: additive (one function), reversible, applied by a human after review. Timestamp must sort after the latest existing migration file.

## 6. Dependencies and permissions
- New packages: none. New app permissions: none.

## 7. Threats and mitigations
- Broken access control (AC / manual check): owner check inside the function via `auth.uid()`; only seven columns updated, so `owner_id`, `active`, season, year, place, court cannot be changed even by a modified client; membership rules from REQ-47 unchanged (owner cannot be removed).
- Tampering with values: server re-validates ranges, ordering and charges; table CHECKs (`end_time > start_time`, `season_end >= season_start`, charges `>= 0`) are the last line of defence.
- Information disclosure: function returns nothing; roster returns ids and display names only; errors shown carry no server text.
- Partial save: team data may be stored while members fail (accepted by the owner). The error text is generic and Save can be pressed again; nothing is lost or exposed.
- Abuse: owner can change charges and remove people without notification (accepted by the requirement, no notification is sent, no history kept).
- Secrets: none; publishable key only.

## 8. Test strategy hints (for the Test Designer)
Mock `services/teams`, `expo-router` (`useLocalSearchParams`, `useRouter`, `useFocusEffect`) and spy on `Alert.alert`.
- Screen tests: AC-1 (Manage Teams: tapping details of an active and an inactive team pushes `/edit-team` with the id; Edit team shows title, prefilled values incl. charges, member list with Remove and the picker), AC-2 (no "Edit schedule"/separate "Edit team" button; switch toggles `setTeamActive` and does not navigate), AC-3 (season/year/place as text, no inputs for them), AC-4 (Save disabled after load; enabled after changing a value, marking a removal, adding a member; disabled again if a value is changed back), AC-5 (change entries, unmount: no service call), AC-6 (service args exactly: `updateTeamDetails(id, values)` and `updateTeamMembers(id, {add, removeUsers, removeExternal})`; inactive team not activated; `router.back`), AC-7 (each invalid case shows its message, no service call, entries stay; equal season dates valid; empty charges allowed), AC-8 (team step fails, or members step fails: one friendly error, entries kept, second Save retries; after a successful team step the retry does not resend team data).
- Unit tests: `validateTeamEdit`; the dirty comparison; `updateTeamDetails` asserts the RPC name and parameters via a mocked `getSupabase().rpc` (no owner id); `getOwnedTeam` time trim and charge formatting.
- Replaced older tests (REQ-58 AC-1..8, REQ-47 AC-1/4/5/6, REQ-69 AC-6, as listed in the issue) must be rewritten by the Test Designer.
- Owner-approved addition (issue comment): `Replaces: REQ-46 AC-1, AC-6, AC-8 - the add-members screen is now the Edit team screen at /edit-team`. In `app/__tests__/acceptance/req-46/addMembersToTeam.test.tsx` only the path assertion `/add-members` becomes `/edit-team`; all other assertions stay. The `/add-members` route is not kept as an alias.
- Server rules (non-owner cannot change, owner cannot be removed) are a manual two-account check plus human review of the migration.

## 9. Rollout and rollback
Order: human reviews and applies the migration first, then merges the app PR. If the app ships first, saving team data fails with the friendly message and nothing changes. Rollback: revert the app PR, then drop `update_team_details`; the old app code still works with `update_team_schedule`/`update_team_members` which stay in the database. Data already saved (changed charges/dates, added or removed members) stays as the owner set it; no history exists, so old values and removed external players cannot be restored automatically.
Size note: the PR deletes `AddMembersScreen`, `add-members` route and `updateTeamSchedule`, so net size is moderate; if it clearly exceeds about 300 changed lines, the developer should stop and say so.

## 10. Open questions
None
