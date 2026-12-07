# Test plan REQ-42
## Public surface the Developer must provide
- My Teams (`/my-teams`): a react-native `Switch` with role `switch`, accessible name exactly "Show inactive teams", `value` false on open, above the team list, visible in loading, empty, error and ready states. A visible text "Show inactive teams" next to it. Changing it fires `onValueChange(boolean)` and reloads the list.
- Switch off: the `teams` query keeps `.eq('active', true)`. Switch on: no `active` filter; the `active` column is selected. No user/owner id is sent.
- Each listed team has the text nodes as today (`S/26`, `Place/Court`, `Mon`, `18:00 - 19:30`, `N players`). Inactive teams: those texts and an extra text node "Inactive" have a red `color` (hex, clearly red such as `#B00020`) and `fontStyle: 'italic'`; active teams have neither and no "Inactive" text.
- Existing testIDs stay: `teams-empty`, `teams-error`; "Try again" button (role button). Empty state only when nothing is listed.
- The switch resets to off when My Teams loses focus (leaving and coming back, e.g. via Manage Teams and `router.back()`).
## Mapping
| AC | Test file | Test name | Type |
|---|---|---|---|
| AC-1 | req-42/inactiveSwitch.test.tsx | AC-1: with no teams ...; with teams ...; shown at the top above the list | screen |
| AC-2 | same | AC-2: with the switch off only my active teams are listed | screen |
| AC-3 | same | AC-3: turning the switch on lists inactive ...; only teams I belong to | screen |
| AC-4 | same | AC-4: ... red, italic and marked "Inactive" ... | screen |
| AC-5 | same | AC-5: turning the switch off again ... | screen |
| AC-6 | same | AC-6: tapping an inactive team shows its players ... | screen |
| AC-7 | same | AC-7: after leaving My Teams and coming back ... | screen |
| AC-8 | same | AC-8: with only inactive teams the empty message ... | screen |
| AC-9 | same | AC-9: (reject/error) friendly error ...; Try again reloads ...; first load fails | screen |
## Older tests changed
None. Existing criteria (REQ-33 AC-7, REQ-44 AC-6/AC-7) stay true because the switch is off by default.
## Not automatable (manual checks)
- Readability of red italic text, one-thumb use of the switch on real iPhone and Android; large text size so the switch label and inactive rows are not cut off; contrast of the red on white.
- That the query itself carries the `active` filter: tests check behaviour (inactive team absent while off), not the query; a unit test of `listMyTeams` is left to the Developer.
## Mocks and fixtures
- `backend` from `helpers/teamsMock` as Supabase client (helper unchanged); `renderRouter('./src/app')`; `listFails` ('reject' | 'error') simulates network/server errors. Teams differ in place, year, weekday and times so single-match queries are unambiguous.
