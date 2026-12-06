# Test plan REQ-40
## Public surface the Developer must provide
- No new route. The "Members" section lives in the existing create-team form (`TeamForm`, route `/add-team`).
- Search field: `TextInput` with `accessibilityLabel="Members"`.
- Suggestions: one `Pressable` per person, `accessibilityRole="button"`, `accessibilityLabel` = the username exactly (nothing else in the label).
- Chosen list: shows the username as text; each row has a remove `Pressable`, role `button`, label `Remove <username>`.
- Texts: a message matching /no members found/i when nothing matches; search failure message with `testID="members-search-error"` (short, friendly, no technical details). The existing `testID="save-error"` is used for save failures.
- Server calls through `getSupabase().rpc(...)` (design note section 5):
  - `rpc('search_members', { p_query, p_exclude })`: `p_query` is the typed text; `p_exclude` is the array of ids of already chosen members. Not called with fewer than 2 trimmed characters. Rows come back as `{ id, username }`.
  - `rpc('create_team', { ...existing params, p_member_ids })`: `p_member_ids` is always an array of exactly the chosen ids (`[]` when none, never the owner's id, no duplicates). No owner, user or role keys.
- The client also filters out already chosen ids from results and caps the shown suggestions at 10.
- Debounce: tests use jest fake timers and advance 1500 ms after typing; a debounce of up to about 1 s is fine.
- On successful save the form closes (back to My Teams, which reloads and shows N + 1 players via the existing `team_members(count)`).

## Mapping
| AC | Test file | Test name | Type |
|---|---|---|---|
| AC-1 | req-40/addMembers.test.tsx | AC-1: the create-team form has a "Members" search field | screen |
| AC-1 | req-40/addMembers.test.tsx | AC-1: with nothing / 1 character / only blanks / 1 character with blanks typed no suggestions and no search | screen (4 cases) |
| AC-2 | req-40/addMembers.test.tsx | AC-2: typing 2 or more characters searches by the typed text and shows usernames | screen |
| AC-2 | req-40/addMembers.test.tsx | AC-2: a suggestion shows the username only | screen |
| AC-2 | req-40/addMembers.test.tsx | AC-2: at most 10 suggestions (server cap and client cap) | screen (2) |
| AC-3 | req-40/addMembers.test.tsx | AC-3: people already chosen are not suggested again / hidden even if returned / owner not suggested | screen (3) |
| AC-4 | req-40/addMembers.test.tsx | AC-4: tap adds and clears the field; remove; choose again after removal; never twice (2 cases) | screen (5) |
| AC-5 | req-40/addMembers.test.tsx | AC-5: exactly the chosen ids, once, form closes; empty list; typed-but-not-chosen not saved | screen (3) |
| AC-6 | req-40/addMembers.test.tsx | AC-6: no members found message (shown / not shown wrongly); search failure (no network, server error) keeps data and Save works | screen (4) |
| AC-7 | req-40/addMembers.test.tsx | AC-7: N chosen members are listed as N + 1 players | screen |
| AC-8 | req-40/addMembers.test.tsx | AC-8: failed save keeps form and members (2 failure kinds); Save again retries | screen (3) |

## Older tests changed
- `app/__tests__/acceptance/req-33/addTeamForm.test.tsx`, REQ-33 AC-5 ("a valid form with empty charges is saved once via create_team..."), approved in `replaced-criteria.md`.
  - Before: no argument key may match `/owner|user|member|role|active/`.
  - Now: no key may match `/owner|user|role|active/` (a member list is now sent), and `p_member_ids` must equal `[]`. Everything else (values, no own id in the payload, stored owner) is unchanged.
- `app/__tests__/helpers/teamsMock.ts` (shared helper) extended: fake `rpc('search_members')` backed by `backend.state.directory` / `searchFails`, and `create_team` stores `p_member_ids` as members after the owner. Existing behaviour unchanged.
- Until the Developer implements the feature, this REQ-33 test fails (expected).

## Not automatable (manual checks)
- Case-insensitive matching, confirmed-e-mail-only search, owner excluded by the server, ownership/role enforcement and atomic save: server rules in SQL; checked with two accounts and by reviewing the migration (the fake server only imitates them).
- An added member sees the team (cannot edit it) and an unrelated account does not: two accounts on phones.
- Keyboard open and large system text with the suggestions: check on a phone.
- The real debounce delay and ignoring of stale answers (not asserted exactly).

## Mocks and fixtures
- `getSupabase()` mocked with `backend.client` from `helpers/teamsMock.ts`; the datetimepicker is replaced by `pickerModule()`.
- Directory users Anna, Anton, Bobby (ids `u-anna`, `u-anton`, `u-bob`) set in `backend.state.directory`; the logged-in user is `ME` (`user-1`).
- Jest fake timers; the debounce is advanced inside `act`. No network, no random data.
- Verified in this run: typecheck passes; the REQ-40 tests fail because the "Members" field does not exist; all other older tests pass. Lint was not run (not permitted in this environment).
