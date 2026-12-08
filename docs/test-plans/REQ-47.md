# Test plan REQ-47

## Public surface the Developer must provide
- Manage Teams: per owned team row one button, role `button`, accessible name `Edit team: <season>, <place>` (for example `Edit team: S/26, Slávia`). No "Add members" text or button. The "Edit schedule" button stays. Route stays `/add-members` with search param `id`.
- Screen header (role `header`) is `Edit team`.
- `services/teams.ts`:
  - `getTeamRoster(teamId)` calls `rpc('team_roster', { p_team })` and returns `{ ok: true, roster: { id, kind: 'user' | 'external', name, isOwner }[] } | { ok: false }` (order as the server returns it; never throws).
  - `updateTeamMembers(teamId, { add, removeUsers, removeExternal })` calls `rpc('update_team_members', { p_team, p_add, p_remove_users, p_remove_external })` with exactly these four keys (arrays of ids, empty arrays when nothing) and returns `{ ok: true } | { ok: false }` (never throws).
  - `addTeamMembers` stays exported and unchanged.
- Member list: each current member's name is shown as text; every non-owner has a button named `Remove <name>` (the owner has none). Names of the members chosen to be added keep their existing `Remove <name>` chip from REQ-46 (names in tests differ from current members).
- Confirmation: `Alert.alert('Remove <name> from this team?', undefined, [Cancel, Remove])`; buttons have the texts `Cancel` and `Remove`; `Remove` marks the member (no request).
- After marking, the `Remove <name>` button is gone; the member may still appear in a "will be removed" line.
- Roster load error: node with `testID="roster-error"` (friendly text, no technical details) and a button `Try again`; no `Remove` buttons while loading or on error.
- Save: button `Save`, `accessibilityState.disabled` true when nothing is added and nothing is marked; one `update_team_members` request per Save (also for additions only). The save error is a node with role `alert`, friendly, no technical details. Marks and additions are kept on failure; on success `router.back()`.
- The member search field keeps the accessible label `Members`; the screen may load the roster in parallel.

## Mapping
| AC | Test file | Test name | Type |
|---|---|---|---|
| AC-1 | req-47/removeMembers.test.tsx | AC-1: each owned team row has an "Edit team" button ... no "Add members" | screen |
| AC-1 | same | AC-1: the team owned by someone else is not shown | screen |
| AC-1 | same | AC-1: pressing "Edit team" of A opens the screen titled "Edit team" for team A | screen |
| AC-2 | same | AC-2: lists owner, app user, external by name; Remove buttons; no contact; adding still works | screen |
| AC-2 | same | AC-2: getTeamRoster returns ids, kind, name and owner flag | service |
| AC-3 | same | AC-3: confirmation title and buttons; external name; Cancel changes nothing (2 tests) | screen |
| AC-4 | same | AC-4: marked, no request, Save enabled; leave without Save; Save disabled when nothing; stays enabled | screen |
| AC-5 | same | AC-5: one request with ids and additions; only user; only external; My Teams count; server state | screen |
| AC-6 | same | AC-6: Save fails (reject / error) keeps state; Save again retries | screen |
| AC-7 | same | AC-7: roster load fails (reject / error), "Try again" loads; service returns ok:false | screen + service |
| AC-8 | same | AC-8: foreign team rejected; owner removal rejected; roster of foreign team refused | service (against fake server) |

## Older tests changed
- `req-46/addMembersToTeam.test.tsx`
  - AC-1, AC-9 (replaced by REQ-47): button queries `Add members...` became `Edit team...` (including the count of 2 buttons).
  - AC-4, AC-5, AC-8 (approved: "Save now sends additions through update_team_members"): the checked rpc is `update_team_members`; the argument key `p_member_ids` became `p_add`; AC-5 also expects `p_remove_users` and `p_remove_external` to be `[]`. The AC-9 service test still checks `addTeamMembers` against `add_team_members`.
  - AC-6 (replaced): assertions unchanged (still true when nothing is marked).
- `req-69/teamRowLook.test.tsx` AC-6: the row button query `Add members` became `Edit team`.
- `helpers/teamsMock.ts`: new fake `team_roster` and `update_team_members`, `state.rosterFails`, optional `id` on external records. Existing behaviour unchanged.

## Not automatable (manual checks)
- AC-8 server part (owner-only, owner cannot be removed, cross-team ids ignored, removed user no longer sees the team through RLS): review the migration and test with two accounts. The tests only check the service contract against a fake server that implements the rules of the design note.
- Large system text, screen reader reading of the confirmation and of the buttons, and the look of the marked state on iOS and Android: check on a phone.

## Mocks and fixtures
- `getSupabase()` returns `backend.client` from `helpers/teamsMock.ts`; `Alert.alert` is spied and not shown; fake timers (search debounce advanced by 1500 ms); no network.
- Team A (owner me "Olga", app user "Peter", external "Ivana" with id `ext-ivana`), team B, and team C owned by someone else. Names are distinct so each query matches one element.
- Failures: `backend.state.rosterFails` and `saveFails` = `'reject'` (no network) or `'error'` (server error, message contains `secret-detail`).
