# Design: REQ-58 Edit the schedule of an owned team in Manage Teams

Status: draft   Risk: high   Requirement: #58

## 1. Context and goal
The owner taps a team in Manage Teams (AC-1), edits weekday, start/end time and season start/end date (AC-1, AC-2), and saves (AC-3). Validation matches Add Team (AC-5, AC-6); failures are friendly and retryable (AC-7). Only the owner may write, enforced on the server (AC-8). My Teams shows the new values on its next load (AC-4). `teams` has no client write policy today (REQ-33); REQ-44 added only `set_team_active`. So the risky part is one more owner-only write path.

## 2. Options considered
| Option | Pros | Cons |
|---|---|---|
| A (chosen) RPC `update_team_schedule(...)`, security definer, owner checked via `auth.uid()`, updates only the five columns | Same pattern as `create_team` / `set_team_active`; cannot touch other columns; no UPDATE policy or column grant; app never sends an owner id | One more SQL function |
| B Column grant `update (weekday, start_time, ...)` + RLS update policy `owner_id = auth.uid()` | No function | RLS cannot limit columns by itself; a later grant widens it by mistake; `with check` must also pin `owner_id` |

## 3. Decision
Option A. One new function validates its input again (same rules as the table checks) and updates the five columns of the team when `owner_id = auth.uid()`. If no row matches (not owner, or no such team) it raises one generic error, so the app cannot tell "not yours" from "missing". The table CHECK constraints (`end_time > start_time`, `season_end >= season_start`) remain the last line of defence. No table or column is added.

## 4. App changes
- Routes: new `app/src/app/edit-team.tsx` (thin, renders `EditTeamScreen`), reads `id` via `useLocalSearchParams`. Register `<Stack.Screen name="edit-team" />` in the logged-in `Stack.Protected` in `app/src/app/_layout.tsx`. Navigation: `router.push({ pathname: '/edit-team', params: { id } })`; on success `router.back()` to Manage Teams.
- `app/src/components/ManageTeamsScreen.tsx`: make the details area of each owned team row a `Pressable` (`accessibilityRole="button"`, label such as "Edit schedule: <season>, <place>") that opens the edit screen. The active `Switch` stays separate and unchanged. Only owned teams are listed there, so non-owners get no entry point (AC-8). Manage Teams already reloads on focus, so it shows the new values (AC-3).
- `app/src/lib/teamValidation.ts`: add `validateSchedule(values)` for the five fields, reusing the same `teamTexts.errors` messages and rules as `validateTeam` (best done by extracting the existing schedule checks so both use one function, with no change of behaviour for Add Team). Type `ScheduleValues = Pick<TeamFormValues, 'weekday'|'startTime'|'endTime'|'seasonStart'|'seasonEnd'>`.
- `app/src/services/teams.ts`: add `getOwnedTeamSchedule(id)` (select the five columns plus season, year, place, court for the header, filtered by `id` and `owner_id = session user`; `{ ok:false }` also when no row) and `updateTeamSchedule(id, values)` calling `rpc('update_team_schedule', { p_team, p_weekday, p_start_time, p_end_time, p_season_start, p_season_end })`. Same `{ ok } | { ok:false, kind }` style and `logDevError` as the rest. Postgres `time` returns "HH:MM:SS"; trim to "HH:MM" when filling the form.
- `app/src/hooks/useEditTeam.ts`: loads the team (status loading / error / ready), holds the values, `submitted` flag, `saving`, `saveError`, and a busy ref against double taps (same pattern as `TeamForm`).
- `app/src/components/EditTeamScreen.tsx`: reuses `DateTimeField` and the weekday option buttons (extract the small `Option` from `TeamForm` only if needed; otherwise a local copy is acceptable to keep the PR small). Shows season/year/place/court as read-only text, no active control (AC-2). "Save" button. Texts added to `app/src/constants/teamTexts.ts` (edit title, edit load error, edit save error "We could not save the change. Check your connection and try again." can reuse `manageSaveError`).
- State handling: loading spinner; load error with "Try again"; no "empty" besides team not found, which is shown as the load error. Save: errors appear under fields after the first "Save" (AC-5, AC-6); a missing value shows its required error; unchanged values are simply saved (AC-6). On save failure the form stays with the entered values, a friendly alert text is shown, and "Save" retries (AC-7). Offline: both failures map to the same friendly text with no technical detail.
- My Teams (AC-4): `useMyTeams` already reloads on focus (REQ-33/39 pattern); verify in implementation, no change expected.

## 5. Data and backend (Supabase)
- Tables / columns: none.
- Function (sketch):
```sql
create function public.update_team_schedule(
  p_team uuid, p_weekday smallint, p_start_time time, p_end_time time,
  p_season_start date, p_season_end date)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_rows int;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if p_weekday is null or p_weekday not between 1 and 7 or p_start_time is null or p_end_time is null
     or p_season_start is null or p_season_end is null
     or p_end_time <= p_start_time or p_season_end < p_season_start then
    raise exception 'invalid schedule';
  end if;
  update public.teams
     set weekday = p_weekday, start_time = p_start_time, end_time = p_end_time,
         season_start = p_season_start, season_end = p_season_end
   where id = p_team and owner_id = v_uid;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then raise exception 'not found or not owner'; end if;
end $$;
revoke all on function public.update_team_schedule(uuid, smallint, time, time, date, date) from public, anon;
grant execute on function public.update_team_schedule(uuid, smallint, time, time, date, date) to authenticated;
```
- Row Level Security: no policy change. `teams` stays select-for-members only, with no insert/update/delete policy (default deny). The function is the only write path besides `create_team` and `set_team_active`. Owner is read from `auth.uid()`, never a parameter; `search_path = ''` and fully qualified names; `anon` has no execute. The edit screen reads one owned team through the existing select policy plus an `owner_id` filter.
- Storage / auth impact: none.
- Migration plan: new file `supabase/migrations/20261210000000_req58_update_team_schedule.sql`, additive (one function), applied by a human after review. Rollback comment at the end: `drop function public.update_team_schedule(uuid, smallint, time, time, date, date);`.

## 6. Dependencies and permissions
- New packages: none (`DateTimeField` already exists).
- New app permissions: none.

## 7. Threats and mitigations
- Broken access control (AC-8): owner check inside the function with `auth.uid()`; the same generic error for "not owner" and "not found"; update restricted to five columns so `owner_id`, `active`, charges, place etc. cannot change. The app also offers the entry only on owned teams, but the server is the real control.
- Tampering with values: the function re-validates ranges and ordering; table CHECKs back it up.
- Information disclosure: the function returns nothing; errors shown to the user carry no server text.
- Abuse: only the owner's own team can be changed; no notification is sent, so no spam vector.
- Secrets: none; only the publishable key is used.

## 8. Test strategy hints (for the Test Designer)
- Screen tests (mock `services/teams`, `expo-router` incl. `useLocalSearchParams`/`useRouter`): AC-1 (tap a team row in Manage Teams opens the edit screen, prefilled, "Save" present), AC-2 (no season/year/place/court inputs, no switch), AC-3 (save calls `updateTeamSchedule` with exactly the id and the five values, then `router.back()`), AC-5 (end not after start; season end before start; equal dates valid; same texts as Add Team), AC-6 (cleared value shows error and the service is not called; unchanged values are saved), AC-7 (service failure shows the friendly text, entered values stay, second press retries), AC-8 app part (Manage Teams lists only owned teams; no edit entry elsewhere).
- Unit tests: `validateSchedule` and the Postgres time trim; service tests mock `getSupabase().rpc` and assert the RPC name and parameters (no owner id passed). AC-4 as a screen test that My Teams shows the values returned by the mocked service after a reload.
- AC-8 server part is a manual check (two accounts) plus human review of the migration; it cannot be automated here.

## 9. Rollout and rollback
Order: human reviews and applies the migration first, then the app PR is merged. If the app ships before the migration, saving fails with the friendly message and nothing changes. Rollback: revert the app PR, then drop the function; no data is changed by the migration itself. Schedule edits already saved stay as the owner set them (no history is kept).

## 10. Open questions
None
