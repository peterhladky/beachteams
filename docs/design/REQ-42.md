# Design: REQ-42 Show or hide inactive teams with a switch on My Teams

Status: draft   Risk: medium   Requirement: #42

## 1. Context and goal
"My Teams" gets a "Show inactive teams" switch (off by default, AC-1). When on, the member's inactive teams join the list in the same order (AC-3), styled red + italic + the word "Inactive" (AC-4), expandable like active ones (AC-6). Turning it off hides them again (AC-5); leaving the screen resets it (AC-7); the empty state and error state follow what is listed (AC-8, AC-9).

## 2. Options considered
| Option | Pros | Cons |
|---|---|---|
| A (chosen) Re-query on toggle: `listMyTeams({ includeInactive })` drops the `active = true` filter when on | Offline/error on toggle shows the existing error + "Try again" (NFR, AC-9); always fresh data; tiny service change | One extra request per toggle |
| B Always load all teams, filter in the app | No request on toggle | Toggle offline can never fail, so AC-9/NFR behaviour is not met; reads inactive data even when the switch is off |

## 3. Decision
Option A. No backend change: the `teams` select policy (`is_team_member(id)`) and the `team_players` RPC do not filter on `active`, so inactive teams of the member are already readable. The switch state lives in the screen hook and is reset whenever the screen loses focus.

## 4. App changes
- Routes: none new. `app/src/app/(tabs)/my-teams.tsx` stays thin.
- `app/src/services/teams.ts`: `listMyTeams(options?: { includeInactive?: boolean })`. Select adds `active`; add `.eq('active', true)` only when `includeInactive` is not true. Add `active: boolean` to `TeamSummary` (`OwnedTeam` already extends it; adjust so `OwnedTeam` keeps working, e.g. make the field required in `TeamSummary` and keep `listOwnedTeams` setting it). Sorting stays `sortTeams` (AC-3). The app still sends no user/owner id.
- `app/src/hooks/useMyTeams.ts`: add `showInactive` state (default false) and `setShowInactive(value)`. Toggling sets state `loading` and reloads with the new flag (the existing `latest` counter drops stale answers, so rapid toggles are safe). `retry` reloads with the current flag. In the `useFocusEffect` cleanup, reset `showInactive` to false (AC-7), so the next focus loads active only. The error state keeps `showInactive` unchanged, so the switch stays visible and on (AC-9).
- `app/src/components/MyTeamsScreen.tsx`: render a row with `Text` label "Show inactive teams" and a react-native `Switch` (`accessibilityRole="switch"`, `accessibilityLabel` = label, `accessibilityState={{ checked }}`, `value`, `onValueChange`) directly under the title/buttons at the top, always visible (loading, empty, error, ready) (AC-1, AC-9). Empty state shows only when ready and the list is empty (AC-8).
- `app/src/components/TeamListItem.tsx`: if `!team.active`, apply a style `inactive` (colour `#B00020`, same red as Manage Teams, which has sufficient contrast on white; `fontStyle: 'italic'`) to the header texts and add a `Text` "Inactive" (from `teamTexts.inactive`) in the header (AC-4). Active teams get neither. Expand/collapse and players loading are unchanged (AC-6).
- `app/src/constants/teamTexts.ts`: add `showInactive: 'Show inactive teams'`.
- State handling: loading = existing spinner; empty = existing message; error = existing message + "Try again"; offline = same as error.
- Text size: header row already wraps (`flexWrap`); the switch row also wraps so large text is not cut off.

## 5. Data and backend (Supabase)
- Tables/columns: none. No migration.
- RLS: unchanged (`teams`: select for members only; no client writes; `team_players` RPC unchanged). No other member's team becomes visible.
- Storage/auth: no impact.
- Migration plan: none.

## 6. Dependencies and permissions
- New packages: none (`Switch` is from react-native).
- New app permissions: none.

## 7. Threats and mitigations
- Information disclosure: only teams the caller already belongs to are returned (server-side RLS); the flag is a client-side query choice, not an access decision. Players of an inactive team are visible only to its members, as today.
- Tampering/abuse: read-only feature; nothing is written.
- Stale data race: rapid toggling could show the wrong list; mitigated by the existing request counter.
- Secrets/tokens: none involved.

## 8. Test strategy hints (for the Test Designer)
- Screen tests (mock `../src/services/teams` or the Supabase client, and `expo-router` incl. `useFocusEffect`/`useIsFocused`): AC-1 (switch labelled, role switch, off, also with zero teams), AC-2 (off: only active listed; query filtered by `active = true`), AC-3 (on: both listed in sort order with the same details), AC-4 (inactive rows have red + italic style and "Inactive"; active rows have neither), AC-5, AC-6 (tap expands and shows players, tap again collapses), AC-7 (blur then refocus: switch off, active only), AC-8 (empty state vs. inactive-only list), AC-9 (service failure on toggle: error + "Try again", switch still visible and on; retry reloads with inactive included).
- Unit tests: `listMyTeams` with and without `includeInactive` (presence of the `active` filter, `active` mapped); `useMyTeams` stale-answer handling.
- Manual checks from the requirement (real phones, large text) stay manual.

## 9. Rollout and rollback
Ships with the app only. Rollback = revert the PR; no data or schema changed, so nothing to undo.

## 10. Open questions
None
