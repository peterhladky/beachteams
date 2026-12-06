# Test plan REQ-39
## Public surface the Developer must provide
- `app/src/lib/teamSort.ts` exports `sortTeams(teams)`: returns a NEW array ordered by `year` desc, `season` (`summer` before `winter`), `weekday` asc, `startTime` asc (string "HH:MM:SS"), then `createdAt` desc. Teams have the fields `id, season, year, place, court, weekday, startTime, endTime, players, isOwner, createdAt` (as in the design note).
- `listMyTeams` (services/teams.ts) must read `owner_id` and `created_at` from the `teams` query and compare `owner_id` with the user of `auth.getSession()` (the test fake provides `owner_id`, `created_at` and a session for `user-1`). It may only query the table `teams` (no direct reads of `team_members`/`profiles` for names).
- Players are loaded with `client.rpc('team_players', { p_team: <teamId> })`, result rows `{ username, role }` with `role` `'owner' | 'player'`, already in display order (owner first). The call happens on expand (first time), exactly with `{ p_team }`; a failed call (rejected promise or `{ error }`) never throws out of the service.
- UI on the My Teams tab (route `/my-teams`, unchanged):
  - Each team row is a `Pressable` with `accessibilityRole="button"` and `accessibilityState={{ expanded: boolean }}` (explicit `false` when collapsed). Pressing the row's text (place/court text) toggles it.
  - Row texts keep the existing format (`Slávia/3`, `Mon`, ...). All texts of a row use `fontWeight` `'bold'` or `>= '700'` when I own the team and a normal weight (not bold; `'400'`/`'600'`/undefined) otherwise. Note: the old `'600'` is NOT counted as bold by the tests.
  - Expanded: one `Text` per player whose text STARTS with the username (e.g. `adam`, `me_user (owner)`); the owner first and bold; other players not bold. The owner's text contains the word "owner" (case-insensitive); other players' texts do not. No e-mail, no ids, no other text containing a user id.
  - Failure of the players load: inside the row a short friendly text (contains one of: "could not", "couldn't", "try again", "problem", "sorry") and a button with the accessible name exactly `Try again`; no technical text. Pressing it calls `team_players` again for that team only.
  - Collapsed rows show no player names; no section headings.
  - Leaving the tab (`My profile` tab) and returning (`My Teams` tab) shows all rows collapsed.

## Mapping
| AC | Test file | Test name | Type |
|---|---|---|---|
| AC-1 | req-39/myTeamsExpand.test.tsx | AC-1: teams are ordered by year, latest first; summer before winter; Monday first; earlier start time first; each level decides before the next | screen |
| AC-1, AC-2 | req-39/sortTeams.test.ts | AC-1 (levels, clock times, no mutation), AC-2 (ties by newest created) | unit |
| AC-2 | req-39/myTeamsExpand.test.tsx | AC-2: full ties newest created first; creation date only breaks ties | screen |
| AC-3 | req-39/myTeamsExpand.test.tsx | AC-3: owned team bold, other not, one list; no section headings (guard test, also passes before the feature) | screen |
| AC-4 | req-39/myTeamsExpand.test.tsx | AC-4: collapsed, no player names (guard test, also passes before the feature); rows are buttons reporting collapsed | screen |
| AC-5 | req-39/myTeamsExpand.test.tsx | AC-5: tap shows all usernames, owner first and bold; other owner case; only tapped team expands; owner named in words | screen |
| AC-6 | req-39/myTeamsExpand.test.tsx | AC-6: tap again hides; re-expand; two teams stay expanded | screen |
| AC-7 | req-39/myTeamsExpand.test.tsx | AC-7: only usernames (no e-mail/ids); rpc with team id only and no other tables; foreign teams not listed | screen |
| AC-8 | req-39/myTeamsExpand.test.tsx | AC-8: friendly message + "Try again" (network and server error), rest of list works, retry reloads, retry can fail again | screen |
| AC-9 | req-39/myTeamsExpand.test.tsx | AC-9: leave and return, all collapsed, players load again | screen |

## Older tests changed
- `app/__tests__/acceptance/req-33/myTeamsList.test.tsx`, REQ-33 AC-7 (listed in `replaced-criteria.md`): before it asserted the order `['Patrónka/2', 'Slávia/3']` (newest created first). Now it asserts `['Slávia/3', 'Patrónka/2']` (summer 2026 before winter 2025). The filter assertions (active only, only my teams, player count) are unchanged. Test name now mentions the new order.
- `app/__tests__/helpers/teamsMock.ts` (shared helper): the fake list rows now also carry `owner_id` and `created_at`; new fake `rpc('team_players')` with `state.usernames`, `state.playersFails`, `state.playersFailFor`. Existing tests are unaffected.

## Not automatable (manual checks)
- Real bold vs normal weight, expand/collapse animation, large system text size and screen-reader announcement of expanded/collapsed: check on an iOS and an Android phone.
- Real RLS and the `team_players` SQL function (only members get names, only username and role): with two accounts; a human reviews the migration before applying it.

## Mocks and fixtures
- `getSupabase` is mocked with `backend.client` from `__tests__/helpers/teamsMock.ts` (fake `auth`, `from('teams')`, `rpc`); no network.
- The fake `team_players` behaves like the design's SQL function: empty for non-members, owner first, then by username (case-insensitive), only `username` and `role`.
- Tab navigation uses `getByRole('tab', { name })` as in REQ-6 tests.
- Currently failing: 25 of 27 screen tests and the unit file (missing `teamSort`); two guard tests (AC-3 no headings, AC-4 no names) pass already by design. The changed REQ-33 AC-7 test also fails until the sorting is implemented.
