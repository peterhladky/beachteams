# Test plan REQ-41
## Public surface the Developer must provide
- `app/src/lib/externalPlayerValidation.ts` exports `validateExternalPlayer(input, existingExternal, chosenMembers)`:
  - `input`: `{ name: string; kind: 'email' | 'whatsapp'; contact: string }`
  - `existingExternal`: `{ name, kind, contact }[]` (already added in the form); `chosenMembers`: `{ id, username }[]`
  - returns `{ ok: true, player: { name, kind, contact } }` (name trimmed) or `{ ok: false, error: string }`. The error never repeats the contact.
  - Duplicate rules: names case-insensitive (trimmed) against external players and chosen app users; e-mail case-insensitive; WhatsApp compared with spaces removed; the same text under a different kind is not a duplicate.
- `TeamForm` (route `/add-team`, opened from My Teams "Add Team") gets an "External players" section with:
  - section text `External players`; text input with accessibility label `Player name`; two `radio` buttons named `E-mail` and `WhatsApp`; text input with accessibility label `Contact`; a `button` named `Add`; the text `Only add people who agree.`
  - one inline error element with `testID="external-error"` (non-empty friendly text, never contains the contact); on error nobody is added and the typed values stay.
  - after a successful add: a single `Text` per player containing the name and the word `external` (e.g. `Maya (external)`), a `button` named `Remove <name>`, name and contact fields cleared.
- `createTeam(values, memberIds, externalPlayers)` in `app/src/services/teams.ts` calls `rpc('create_team', { ...existing, p_member_ids, p_external })` where `p_external` is always an array of `{ name, kind: 'email' | 'whatsapp', contact }` in the order added (`[]` when none). No owner/user/role/team id keys.
- `listTeamPlayers(teamId)` also reads `from('team_external_players').select('name, team_external_contacts(kind, value)').eq('team_id', teamId)`. The test mock returns the embedded contact as a single object `{ kind, value }` or `null` (like PostgREST for a one-to-one relation; `null` for non-owners). The contact table is never queried directly.
- `listMyTeams` selects `team_members(count), team_external_players(count)`; `players` = sum of both counts.
- `TeamPlayers`: external row = one `Text` `<name> (external)` with `accessibilityLabel` starting `<name>, external`; for the owner the contact is shown as text (name and contact may be in separate texts); with no contact (`null`) no e-mail/number is rendered anywhere (text or label).

## Mapping
| AC | Test file | Test name | Type |
|---|---|---|---|
| AC-1 | externalPlayers.test.tsx | AC-1: the "External players" section has a player name field, ... and the note | screen |
| AC-2 | externalPlayerValidation.test.ts | AC-2: a name that is %s is rejected / a name of %s is accepted / same name as external or chosen app user | unit |
| AC-2 | externalPlayers.test.tsx | AC-2: a name that is %s shows an error and nobody is added; exactly 3 / 20 accepted; same name as external / as chosen app user | screen |
| AC-3 | externalPlayerValidation.test.ts | AC-3: e-mail ... accepted/rejected; WhatsApp number ... accepted/rejected; duplicate e-mail / number; kinds do not clash | unit |
| AC-3 | externalPlayers.test.tsx | AC-3: with "E-mail" / "WhatsApp" chosen, the contact ... shows an error; numbers accepted; duplicate e-mail / number; values kept after an error | screen |
| AC-4 | externalPlayers.test.tsx | AC-4: a valid player appears ... fields cleared; several players; "Remove <name>" removes and is not saved; re-add | screen |
| AC-4 | externalPlayerValidation.test.ts | AC-4: a valid input returns the player with trimmed name, kind and contact | unit |
| AC-5 | externalPlayers.test.tsx | AC-5: Save sends the team once with exactly the added players; empty list; typed-not-added not saved; with app users; player count includes external; failed save keeps everything and retries | screen |
| AC-6 | externalPlayers.test.tsx | AC-6: the registered member becomes a regular player (username shown, not the typed name), no external player created | screen (fake server matches by e-mail) |
| AC-7 | externalPlayers.test.tsx | AC-7: the owner sees each external player with the name, "external" and the contact; registered players listed; contact read with the players query | screen |
| AC-8 | externalPlayers.test.tsx | AC-8: a member who is not the owner sees name and "external", no e-mail or phone anywhere; "external" is in the accessible label | screen |

## Older tests changed
- `app/__tests__/acceptance/req-39/myTeamsExpand.test.tsx`, REQ-39 AC-7 ("the app asks the server for players with the team id only and never reads members/profiles tables directly"). Before: every `from(...)` call was on `teams`. Now: every call is on `teams` or `team_external_players`, and `team_members` / `profiles` are still never read directly. Reason: REQ-41 reads the external names from their own table (replaced criterion approved by the owner).
- REQ-33 AC-5 and REQ-40 AC-5 tests were checked and need no change: they assert the member ids and the absence of owner/user/role keys, which stays true with the extra `p_external` argument.
- `app/__tests__/helpers/teamsMock.ts` was extended (fake `team_external_players` table, `p_external` handling and e-mail matching in `create_team`, external counts in the team list). Older tests still pass with it.

## Not automatable (manual checks)
- Contact visible only to the owner at database level (RLS): review the migration and check with three accounts (owner, other member, unrelated account).
- AC-6 server rule (confirmed e-mail only, ignoring upper/lower case, contact not kept): check with two accounts after the migration is applied. The tests only cover that the app sends the list and shows the result.
- Contact deleted with the team and with its external player (cascade): review the migration.
- Keyboard type (e-mail / phone), the E-mail/WhatsApp choice and large system text on an iOS and an Android phone.

## Mocks and fixtures
- `teamsMock.ts` `backend` fake: `state.registeredEmails` (lower-case e-mail -> user id, confirmed members) drives AC-6; `TeamRecord.externals` seeds external players for AC-7/AC-8; the fake server returns the contact only when the logged-in user owns the team.
- Supabase and the date/time picker are mocked at the module boundary; fake timers only for the member search debounce; no network.
