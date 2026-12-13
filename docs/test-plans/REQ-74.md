# Test plan REQ-74
## Public surface the Developer must provide
- Route `/edit-team?id=<teamId>` (`app/src/app/edit-team.tsx`) is the one Edit team screen, header (role `header`) `Edit team`. The route `/add-members` is removed (no alias).
- Manage Teams row: exactly one button for editing, the details area, with accessible name `Edit team: <season>, <place>` (e.g. `Edit team: S/26, Slávia`). No button named `Edit schedule` or `Add members`. The `Active` switch stays a separate `switch` named `Active: <season>, <place>`; toggling it never navigates.
- Edit team screen:
  - read-only text for season/year (e.g. `S/26`, via `formatSeason`) and place/court (e.g. `Slávia/3`); no text input, radio or switch for season, year, place, court. The only text inputs are the two charges and the member search.
  - weekday radios `Monday`..`Sunday` with `accessibilityState.checked`; buttons `Start time, HH:MM`, `End time, HH:MM`, `Season start date, YYYY-MM-DD`, `Season end date, YYYY-MM-DD` (as on Add Team / REQ-58).
  - charge inputs labelled `Total court charge (EUR, optional)` and `Charge per person (EUR, optional)` (`accessibilityLabel`, `value` is the text, `onChangeText`); the text of 40 must read as the number 40 (`40` or `40.00`), a null charge is `''`.
  - members: everything of REQ-47 / REQ-46 stays (names, `Remove <name>` buttons with the `Remove <name> from this team?` confirmation via `Alert.alert`, marked list, `roster-error` + `Try again`, member search with label exactly `Members`, `Remove <name>` for chosen additions). No other element may have the accessibility label exactly `Members`.
  - field errors use the Add Team testIDs `error-weekday`, `error-startTime`, `error-endTime`, `error-seasonStart`, `error-seasonEnd`, `error-totalCharge`, `error-chargePerPerson` with the `teamTexts.errors` messages.
  - one save error: testID `save-error`, `accessibilityRole="alert"`, friendly text, and it is the only `alert` shown after a failed save. Team load failure: testID `edit-load-error` plus `Try again`.
  - `Save` button: `accessibilityState.disabled === true` while nothing changed, while the member list is not loaded, and while saving; enabled after any team value change, a marked removal or a chosen addition; disabled again when every value equals the loaded one and no member change is left.
  - Save does nothing visible beyond `router.back()` on success; on failure the screen stays and keeps all entries; no "discard changes?" question on leaving.
- `app/src/lib/teamValidation.ts`: `TeamEditValues` = the five schedule values + `totalCharge: string` + `chargePerPerson: string`; `validateTeamEdit(values): TeamErrors` with the same texts as `validateTeam` (charges may be empty).
- `app/src/services/teams.ts`: `updateTeamDetails(teamId, values: TeamEditValues)` calls `rpc('update_team_details', { p_team, p_weekday, p_start_time, p_end_time, p_season_start, p_season_end, p_total_charge, p_charge_per_person })` (exactly these keys; charges via `parseCharge`, `null` when empty) and returns `{ ok: true }` or `{ ok: false }`, never throwing. `getOwnedTeam(...).team.schedule` keeps its five keys and gains `totalCharge` and `chargePerPerson` as strings (`''` when null). `updateTeamSchedule` is no longer used by the app.
- Save order and calls: team data first via `update_team_details` only when a team value changed; members via `update_team_members` (`p_team`, `p_add`, `p_remove_users`, `p_remove_external`) only when an addition or removal exists; stop at the first failure and show one error; a retry does not resend team data that was already stored.

## Mapping
| AC | Test file | Test name | Type |
|---|---|---|---|
| AC-1 | req-74/editTeam.test.tsx | AC-1: the details area of an active team opens "Edit team" ... | screen |
| AC-1 | req-74/editTeam.test.tsx | AC-1: the details area of an inactive team opens "Edit team" ... | screen |
| AC-1 | req-74/editTeam.test.tsx | AC-1: a team without charges shows empty charge fields | screen |
| AC-1 | req-74/editTeam.test.tsx | AC-1: when the team cannot be loaded a friendly error with "Try again" ... | screen |
| AC-1 | req-74/editTeamLogic.test.ts | AC-1: getOwnedTeam returns the charges as text ... (2 tests) | unit |
| AC-2 | req-74/editTeam.test.tsx | AC-2: no row has an "Edit schedule" button or a separate "Edit team" button ... | screen |
| AC-2 | req-74/editTeam.test.tsx | AC-2: switching an inactive team on / an active team off ... does not open Edit team | screen |
| AC-3 | req-74/editTeam.test.tsx | AC-3: season, year and place are shown as text and there is no input ... | screen |
| AC-3 | req-74/editTeamLogic.test.ts | AC-3: validateTeamEdit does not ask for season, year or place | unit |
| AC-4 | req-74/editTeam.test.tsx | AC-4: Save is disabled after loading ...; changing the %s enables Save (7 values); changing back disables; removal; addition | screen |
| AC-5 | req-74/editTeam.test.tsx | AC-5: after changing values, marking a removal and adding a member, leaving sends nothing ... | screen |
| AC-6 | req-74/editTeam.test.tsx | AC-6: Save updates exactly this team, stores the additions and removals, and My Teams shows the new data | screen |
| AC-6 | req-74/editTeam.test.tsx | AC-6: editing an inactive team keeps it inactive ...; changing only members sends no team data request | screen |
| AC-6 | req-74/editTeamLogic.test.ts | AC-6: updateTeamDetails ... (3 tests) | unit |
| AC-7 | req-74/editTeam.test.tsx | AC-7: end time equal/before start; season end before start; invalid charges (5 values); equal dates valid; empty charges valid; fix then save | screen |
| AC-7 | req-74/editTeamLogic.test.ts | AC-7: validateTeamEdit ... (several tests) | unit |
| AC-8 | req-74/editTeam.test.tsx | AC-8: team data fails / member changes fail (reject, error); retry does not resend team data; roster not loaded | screen |
| AC-8 | req-74/editTeamLogic.test.ts | AC-8: updateTeamDetails reports { ok: false } ... | unit |

## Older tests changed
- `req-46/addMembersToTeam.test.tsx` (REQ-46 AC-1, AC-6, AC-8; approved by the owner comment `Replaces: REQ-46 AC-1, AC-6, AC-8`): three path assertions `toHavePathname('/add-members')` are now `'/edit-team'`. Nothing else changed.
- `req-47/removeMembers.test.tsx` (mechanical, same reason; also REQ-47 AC-1/4/5/6 are replaced): three path assertions `'/add-members'` -> `'/edit-team'`. Nothing else changed.
- `req-58/editTeamSchedule.test.tsx` (REQ-58 AC-1..AC-8, replaced): rows are opened with `^Edit team` instead of `Edit schedule`; save calls are `update_team_details` with the two charges added (seeded `total_charge`/`charge_per_person`); AC-2 now says the charges are editable (season, year, place, court and the switch are still absent); AC-6 "unchanged values are saved" became "unchanged values cannot be saved: Save is disabled and nothing is sent"; AC-8 now expects two `Edit team` entries, no `Edit schedule`, and none for a team I only play in. AC-1, AC-3, AC-4, AC-5, AC-7 assertions are unchanged except the rpc name and key list.
- `req-58/editTeamScheduleLogic.test.ts` (REQ-58 AC-3, AC-7, AC-8): `updateTeamSchedule` became `updateTeamDetails` with the eight arguments; the `validateSchedule` tests are unchanged.
- `req-69/teamRowLook.test.tsx` (REQ-69 AC-6, AC-7): AC-6 now expects no `Edit schedule` button, exactly one `Edit team` button and the switch, and that pressing it opens `/edit-team`; the second AC-6 test presses `Edit team` instead of `Edit schedule`; AC-7 Manage Teams button count `>= 2` became `>= 1` (the 44-point height check is unchanged).
- `helpers/teamsMock.ts` (additive): `total_charge` / `charge_per_person` on `TeamRecord` and in the `teams` select, fake `update_team_details`, and the failure switches `state.detailsFails` and `state.membersFails`.

## Not automatable (manual checks)
- AC-7 "an empty required value": the weekday radios and pickers cannot be cleared in the UI; this is covered only by the `validateTeamEdit` unit test. A human checks that no required field can be left empty.
- Server rules (non-owner cannot change team data or members, owner cannot be removed, `update_team_details` re-validation): two-account check on a phone and human review of the migration before it is applied.
- Look and feel on iOS and Android, 44 point buttons on the Edit team screen, dynamic text size, screen reader labels of the read-only values.
- A partly failed save (team data stored, members not) is accepted by the owner; the tests only check the single error, kept entries and the retry.

## Mocks and fixtures
- `app/__tests__/helpers/teamsMock.ts` (see above). Teams differ in place, season, weekday, times, charges and members so single-match queries are unambiguous; a third team is only played in (owned by someone else). Fake timers are used for the member search debounce (`settle()`), no real network.
