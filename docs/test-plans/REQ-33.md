# Test plan REQ-33

## Public surface the Developer must provide
Tests render the real route tree (`renderRouter('./src/app', { initialUrl: '/my-teams' })`) with a logged-in session. They mock only `app/src/lib/supabase` (`getSupabase()` returns `{ auth, rpc, from }`) and `@react-native-community/datetimepicker`. Fakes: `app/__tests__/helpers/teamsMock.ts` (a fake database with RLS emulation, plus a fake picker). All queries use `hidden: true`.

**Supabase calls (as in docs/design/REQ-33.md)**
- Save: `supabase.rpc('create_team', args)`. Args are exactly these keys: `p_season` (`'winter'|'summer'`), `p_year` (number or numeric string), `p_place`, `p_court` (trimmed), `p_weekday` (1 = Monday ... 7 = Sunday), `p_start_time`, `p_end_time` (`HH:MM` or `HH:MM:SS`), `p_season_start`, `p_season_end` (`YYYY-MM-DD`, local date, no UTC shift), `p_total_charge`, `p_charge_per_person` (number, or `null` when empty). No key about owner/user/member/role/active and no user id may be sent.
- A rejected promise or a `{ error }` result from `rpc` is a failed save.
- List: `supabase.from('teams').select(...).eq('active', true).order('created_at', { ascending: false })`, awaited. No owner/user filter in the client (RLS decides). Rows have `id, season ('winter'|'summer'), year, place, court, weekday (1-7), start_time ('HH:MM:SS'), end_time, team_members: [{ count }]`. The fake applies `eq` and `order` only if the code calls them.
- The code must not call any other `from` table or `rpc` name.

**Screens**
- `/my-teams` (list): on mount and on focus it loads the list, so returning from the form refreshes it. Elements:
  - button role `button`, name `Add Team`; exactly one on the screen, shown with and without teams.
  - empty state: element with `testID="teams-empty"` and a non-empty plain text child. Not shown when teams exist, nor in the error state.
  - error state: `testID="teams-error"` with a non-empty text child without technical details, plus a `button` named `Try again` that reloads.
  - each team row has separate `Text` elements with exactly: `S/26` (letter S or W and 2-digit year), `Slávia/3` (place/court), `Mon` (3-letter day: Mon Tue Wed Thu Fri Sat Sun), `18:00 - 19:30` (seconds removed), and a count text matching `/\b1 player/` (`2 players` for 2 members). Rows keep the order returned by the query.
- `/add-team` (form route, opened by `Add Team`; `router.back()` after a successful save):
  - `radio` controls named `Winter`, `Summer`; `radio` controls named `Monday` ... `Sunday`.
  - text inputs by accessibility label: `Year` (controlled, preset to the current year as a string), `Place`, `Court`, a label starting with `Total court charge` and one starting with `Charge per person`.
  - date/time fields are buttons whose accessible name STARTS WITH `Start time`, `End time`, `Season start date`, `Season end date` (the name may append the chosen value). Pressing one opens the picker for that field only, so at most one picker is rendered at a time. The picker is the default export of `@react-native-community/datetimepicker` (`onChange(event, date)`) or `DateTimePickerAndroid.open({ onChange })`. The tests give back local-time `Date`s: time from `getHours()/getMinutes()`, date from `getFullYear()/getMonth()/getDate()`. The picker must close after a `set` event.
  - `Save` button: role `button`, name `Save`.
  - field errors: a plain `Text` with `testID="error-<field>"` and non-empty text, `<field>` in `season, year, place, court, weekday, startTime, endTime, seasonStart, seasonEnd, totalCharge, chargePerPerson`. An error exists only for fields that are invalid. Errors are shown only after Save is pressed. The end-after-start rules are only checked when both values are present.
  - save failure: `testID="save-error"`, non-empty friendly text without technical details. The form stays open and all values are kept. Pressing `Save` again retries.
- Validation (AC-3/4): required = season, year, place, court, weekday, start, end, season start, season end. Place: 1-2 words, max 30 characters, blank-only counts as empty. Court: 1-2 characters. Year: exactly 4 digits. End time must be after start time. Season end date must not be before the start date (equal is OK). Charges: optional, >= 0, max 2 decimals (`0`, `1.50` are valid; `-1`, `1.234` are not). Nothing is sent to `rpc` while any error is shown.
- Route `add-team` must be registered inside the logged-in guard of `src/app/_layout.tsx`.

## Mapping
| AC | Test file | Test name | Type |
|---|---|---|---|
| AC-1 | req-33/myTeamsList.test.tsx | AC-1: with no teams ... empty-state message and an "Add Team" button | screen |
| AC-1 | req-33/myTeamsList.test.tsx | AC-1: the "Add Team" button is also there when teams exist ... | screen |
| AC-2 | req-33/addTeamForm.test.tsx | AC-2: tapping "Add Team" opens a form with ... | screen |
| AC-2 | req-33/addTeamForm.test.tsx | AC-2: the day of the week can be chosen from Monday to Sunday | screen |
| AC-2 | req-33/addTeamForm.test.tsx | AC-2: the year is preset to the current year ... | screen |
| AC-3 | req-33/addTeamForm.test.tsx | AC-3: saving an untouched form ... (and the all-empty test, 9 per-field tests, blank place) | screen |
| AC-4 | req-33/addTeamForm.test.tsx | AC-4: (13 invalid cases) shows an error for that field only and saves nothing | screen |
| AC-4 | req-33/addTeamForm.test.tsx | AC-4: several invalid fields at once each get their own, different message | screen |
| AC-4 | req-33/addTeamForm.test.tsx | AC-4: values exactly on the limits are accepted ...; a place of exactly 30 characters ... | screen |
| AC-5 | req-33/addTeamForm.test.tsx | AC-5: a valid form with empty charges is saved once via create_team ... | screen |
| AC-5 | req-33/addTeamForm.test.tsx | AC-5: Winter and another day ...; entered charges are sent as amounts | screen |
| AC-6 | req-33/addTeamForm.test.tsx | AC-6: after a successful save the list shows the new team without a manual reload | flow |
| AC-6 | req-33/myTeamsList.test.tsx | AC-6: a listed team shows only ...; winter teams use the letter W ... | screen |
| AC-7 | req-33/myTeamsList.test.tsx | AC-7: only the active teams I belong to are listed, the newest created first | screen |
| AC-8 | req-33/addTeamForm.test.tsx | AC-8: when saving fails (no network / server error) ... | screen |
| AC-8 | req-33/addTeamForm.test.tsx | AC-8: after a failed save the member can try again ... | screen |
| NFR offline | req-33/myTeamsList.test.tsx | NFR offline: ... error state with "Try again"; server error ... | screen |

## Not automatable (manual checks)
- Real RLS isolation (AC-7 on the server, the owner is set by the server): the jest fake only emulates it. A human checks with two accounts that a team created by one is not visible to the other, and reviews the SQL migration before applying it.
- Real time and calendar pickers on iOS and Android: the pickers are replaced by a fake. Check on a phone that they open, can be used and show the chosen value.
- Form with on-screen keyboard open and large system text size; screen reader reading of errors.
- Loading indicators (list fetch, saving): no deterministic assertion without timers.
- "Add Team" button position at the top of the screen (AC-1): layout, check visually.
- Contrast and dynamic text size (accessibility NFR).

## Mocks and fixtures
- `app/src/lib/supabase` mocked at the module boundary with `backend.client` (`__tests__/helpers/teamsMock.ts`), using `createAuthMock` from `authMock.ts` with a session. A fake in-memory `teams` store, with failure switches `listFails` and `saveFails`.
- `@react-native-community/datetimepicker` mocked: default component renders a `Confirm picker` button that reports `pickerControl.next`; `DateTimePickerAndroid.open` reports it immediately.
- No network, timers or random data. Expected state now: all 45 tests fail because there is no "Add Team" button, empty/error state or form yet.
