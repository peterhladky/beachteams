# Test plan REQ-46

## Public surface the Developer must provide
- Route `/add-members` (file `app/src/app/add-members.tsx`), team id in search param `id`; registered in `_layout.tsx`.
- Manage Teams: one button per owned team row, role `button`, accessible name starts with `Add members` and contains the place, e.g. `Add members: Summer 2026, Slávia`. It must not contain the text `Edit schedule`.
- Add-members screen: search field with accessible label `Members` (reuse `MemberPicker`); suggestions are buttons named by username; chosen people have a button `Remove <username>`; button `Save` (role button, `accessibilityState.disabled` true when nobody is chosen); save error is a node with role `alert` and friendly text without technical details; search error keeps `testID="members-search-error"`; empty search shows `No members found`.
- `services/teams.ts`: `addTeamMembers(teamId: string, memberIds: string[])` returning `{ ok: true } | { ok: false }`; calls `rpc('add_team_members', { p_team, p_member_ids })` with exactly those two keys.
- Search calls `rpc('search_team_candidates', { p_team, p_query, p_exclude })`; `p_exclude` = ids already chosen.
- After a successful save the screen closes (`router.back()`), and My Teams refetches on focus so the player count rises.
- Debounce for the search stays <= 1500 ms (tests advance fake timers by 1500 ms).

## Mapping
| AC | Test file | Test name | Type |
|---|---|---|---|
| AC-1 | req-46/addMembersToTeam.test.tsx | AC-1: every owned team row ... add-members button ... | screen |
| AC-1 | same | AC-1: the search on the screen is made for the team whose button was pressed | screen |
| AC-2 | same | AC-2: with %s typed no suggestions are shown and no search is sent (4 rows) | screen |
| AC-2 | same | AC-2: typing 2 or more characters ...; username only; at most 10 | screen |
| AC-3 | same | AC-3: already member / owner / member of another team only / already chosen | screen |
| AC-4 | same | AC-4: tap adds and clears; remove and choose again; no duplicates | screen |
| AC-5 | same | AC-5: saving adds exactly the chosen people ...; My Teams shows the increased player count | screen |
| AC-6 | same | AC-6: Save disabled with nobody chosen; enabled/disabled again | screen |
| AC-7 | same | AC-7: "No members found"; search fails (reject / error) keeps list, save works | screen |
| AC-8 | same | AC-8: saving fails (reject / error), list kept, second save retries | screen |
| AC-9 | same | AC-9: button only for owned teams; request for a foreign team rejected | screen + service |

## Older tests changed
None. Only `app/__tests__/helpers/teamsMock.ts` was extended with fake `search_team_candidates` and `add_team_members` functions (new branches only; existing behaviour unchanged).

## Not automatable (manual checks)
- AC-9 server part (non-owner rejected by `is_team_owner`), exclusion of owner/members and confirmed-only search by the server, case-insensitivity: review the migration `20261211000000_req46_add_team_members.sql` and test with two accounts.
- Keyboard open, large system text, screen reader labels: check on a phone.

## Mocks and fixtures
- `getSupabase()` returns `backend.client` from `helpers/teamsMock.ts` (fake rpc/from, RLS emulated). The fake server enforces owner-only, excludes owner, members and `p_exclude`, max 10, and appends members on `add_team_members`.
- Failures: `backend.state.searchFails` / `saveFails` = `'reject'` (network) or `'error'` (server, message contains `secret-detail`).
- Fake timers; no network, no sleeps. Directory names differ so each query has a single match.
