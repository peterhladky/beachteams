# Test plan REQ-58
## Public surface the Developer must provide
- Route `/edit-team?id=<teamId>` (`app/src/app/edit-team.tsx`), registered in the logged-in stack; the team id is read with `useLocalSearchParams`.
- Manage Teams: each owned team row has a button (`accessibilityRole="button"`) whose accessible name starts with `Edit schedule` and contains the place, e.g. `Edit schedule: S/26, Slávia`. The active `Switch` stays separate. Non-owned teams never get this button (also not on My Teams).
- Edit screen: button `Save`; weekday radios named `Monday`..`Sunday` with `accessibilityState.checked`; `DateTimeField` buttons named `Start time, HH:MM`, `End time, HH:MM`, `Season start date, YYYY-MM-DD`, `Season end date, YYYY-MM-DD` (same labels as Add Team; form pre-filled; "HH:MM:SS" from the database trimmed to "HH:MM"). No inputs/radios for season, year, place, court or charges; no `switch`.
- Field errors use the Add Team testIDs `error-weekday`, `error-startTime`, `error-endTime`, `error-seasonStart`, `error-seasonEnd` and the Add Team texts. The save failure text uses testID `save-error` (friendly, no technical detail).
- On success the screen goes back (`router.back()`) to Manage Teams, which reloads on focus.
- `app/src/lib/teamValidation.ts`: `validateSchedule({ weekday, startTime, endTime, seasonStart, seasonEnd })` returns `TeamErrors` with the `teamTexts.errors` messages (null values = missing).
- `app/src/services/teams.ts`: `updateTeamSchedule(id, { weekday, startTime, endTime, seasonStart, seasonEnd })` calls `rpc('update_team_schedule', { p_team, p_weekday, p_start_time, p_end_time, p_season_start, p_season_end })` (exactly these keys, no owner id) and returns `{ ok: true }` or `{ ok: false, ... }`, never throwing. Loading the team for the form may use `from('teams').select(...).eq('id', id).eq('owner_id', ...)` with `.single()`/`.maybeSingle()` or a list call; the fake supports both.

## Mapping
| AC | Test file | Test name | Type |
|---|---|---|---|
| AC-1 | editTeamSchedule.test.tsx | AC-1: tapping an owned active team opens an edit screen ... | screen |
| AC-1 | editTeamSchedule.test.tsx | AC-1: an inactive owned team can be opened too ... | screen |
| AC-2 | editTeamSchedule.test.tsx | AC-2: season, year, place, court and charges cannot be edited ... | screen |
| AC-3 | editTeamSchedule.test.tsx | AC-3: saving a valid change updates exactly that team ... | screen |
| AC-3 | editTeamSchedule.test.tsx | AC-3: editing an inactive team keeps it inactive | screen |
| AC-3 | editTeamScheduleLogic.test.ts | AC-3: updateTeamSchedule calls the server function ... | unit |
| AC-4 | editTeamSchedule.test.tsx | AC-4: after a change, My Teams shows the new day and times | screen |
| AC-5 | editTeamSchedule.test.tsx | AC-5: end time equal/before start; season end before start; equal dates valid | screen |
| AC-5 | editTeamScheduleLogic.test.ts | AC-5: validateSchedule ... (2 tests) | unit |
| AC-6 | editTeamSchedule.test.tsx | AC-6: unchanged values are saved without an error ... | screen |
| AC-6 | editTeamScheduleLogic.test.ts | AC-6: validateSchedule reports each missing value ... | unit |
| AC-7 | editTeamSchedule.test.tsx | AC-7: when saving fails (reject / error) ... retries | screen |
| AC-7 | editTeamScheduleLogic.test.ts | AC-7: updateTeamSchedule reports { ok: false } ... | unit |
| AC-8 | editTeamSchedule.test.tsx | AC-8: Manage Teams offers an edit entry ... / My Teams has no edit entry ... | screen |
| AC-8 | editTeamScheduleLogic.test.ts | AC-8: when the server rejects a team I do not own ... | unit (app side of the fake server) |

## Older tests changed
None

## Not automatable (manual checks)
- AC-6 (clearing a required value in the UI): the weekday radios and pickers cannot be cleared on a pre-filled form, so a missing value is covered only by the `validateSchedule` unit test. A human checks that the form offers no way to leave a field empty.
- AC-8 server part: the real owner-only rule lives in the SQL function. Human check with two accounts, and review of the migration before applying it.
- Pickers on real iOS/Android phones, keyboard and large text layout, screen reader labels, loading indicators.

## Mocks and fixtures
- `app/__tests__/helpers/teamsMock.ts` extended (additive): optional `season_start`/`season_end` on `TeamRecord` (returned by the `from('teams')` select, stored by `create_team`), a fake `rpc('update_team_schedule')` (owner from the session, updates only the five columns, generic error for not owner/missing, honours `saveFails`), and `.single()`/`.maybeSingle()` on the query builder.
- Teams in the tests differ in place and times so single-match queries are unambiguous.
