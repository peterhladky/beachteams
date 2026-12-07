# Test plan REQ-44
## Public surface the Developer must provide
- Route `/manage-teams` (`app/src/app/manage-teams.tsx`), registered in the logged-in stack; back returns to My Teams.
- My Teams: button with role `button`, accessible name exactly "Manage Teams", always visible next to "Add Team"; press navigates to `/manage-teams`.
- Manage Teams screen, one row per owned team (active and inactive) showing, as text nodes, the same strings as My Teams (`S/26`, `Place/Court`, `Mon`, `18:00 - 19:30`) and the text `Inactive` for inactive teams only.
- Per row a `Switch` (role `switch`, accessible name containing the place, e.g. "Active: S/26, Slávia"), `value` = team is active; changing it fires `onValueChange`.
- testIDs: `manage-empty` (empty message), `manage-error` (load error text), `manage-save-error` (save error text). A "Try again" button (role button, name "Try again") on load error.
- Switch off on an active team: `Alert.alert('Deactivate this team?', undefined, [Cancel (style cancel), Deactivate])`, nothing saved before "Deactivate". Switch on: no alert, saved directly.
- Saving: `supabase.rpc('set_team_active', { p_team, p_active })` with exactly these two arguments. The row changes only after success (switch value and "Inactive" mark stay on failure).
- Listing: `from('teams')` filtered with `.eq('owner_id', <session user id>)`, no `active` filter; must select the `active` column. Reloads on focus so My Teams reflects changes after going back.
- Friendly errors must not contain technical details.
## Mapping
| AC | Test file | Test name | Type |
|---|---|---|---|
| AC-1 | req-44/manageTeams.test.tsx | AC-1: ... no teams / ... also shown with teams, pressing opens screen | screen |
| AC-2 | same | AC-2: lists exactly my two owned teams ... | screen |
| AC-3 | same | AC-3: with no owned team a short friendly empty message | screen |
| AC-4 | same | AC-4: when loading fails (reject/error) ... Try again | screen |
| AC-5 | same | AC-5: switching ... asks ...; AC-5: pressing "Cancel" ... | screen |
| AC-6 | same | AC-6: "Deactivate" saves only the active flag ...; AC-6: after returning to My Teams ... | screen |
| AC-7 | same | AC-7: switching an inactive team on ...; AC-7: reactivated team is listed on My Teams again | screen |
| AC-8 | same | AC-8: when deactivating fails (reject/error) ...; AC-8: when reactivating fails ... | screen |
## Older tests changed
None. Only the shared helper `app/__tests__/helpers/teamsMock.ts` was extended: a fake `set_team_active` RPC (owner-only, honours `saveFails`) and the `active` column in the fake `teams` select. All 306 older tests still pass.
## Not automatable (manual checks)
- Server rule (non-owner cannot change someone else's team; RLS/SQL review): with two accounts, try to deactivate/reactivate a team owned by the other account; review the migration before applying it.
- Button placement, loading indicators, dialog look on iOS/Android, large text, screen reader labels: check on a phone.
## Mocks and fixtures
- `backend` from `helpers/teamsMock` as the Supabase client; `Alert.alert` spied; `expo-router` real, rendered with `renderRouter('./src/app')`; `router.back()` used to return to My Teams. `listFails` / `saveFails` ('reject' | 'error') simulate network and server errors.
