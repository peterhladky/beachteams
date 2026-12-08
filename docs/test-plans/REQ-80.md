# Test plan REQ-80

## Public surface the Developer must provide
All tests go through the real app: route `/` (Play calendar) -> press a play -> pop-up. The Supabase client is faked at `getSupabase()`; the feature must use `rpc` only (`from(...)` fails the test) with exactly the function names and arguments of `docs/design/REQ-80.md`:
- `rpc('replacement_offer_players', { p_team, p_play_date: 'YYYY-MM-DD' })` -> rows `{ user_id | null, external_id | null, name, is_owner, is_me, in_offer }` (all players of the team)
- `rpc('replacement_candidates', { p_team })` -> rows `{ id, username }` (only the name may be shown; never any other field)
- `rpc('create_replacement_offer', { p_team, p_play_date, p_user_ids: string[], p_external_ids: string[], p_charge: number | null, p_recipient_ids: string[] })`. `p_charge` `null` (or 0) = no charge; comma input `12,5` is sent as `12.5`. Recipients may be `[]` or `null` for "everybody". A call that throws, or returns `{ error }` (also code `23505`), is a failure; no server text may be shown.
- Pop-up (`PlayPlayersModal` opened from the calendar) and form live in the same modal:
  - button (role `button`) named exactly `Call for replacement`, only when the play day is today or later (device date); the existing `Close` button and player names remain.
  - form: button `Save offer`, button `Cancel`, a text input with an accessibility label containing `charge` (its `value` prop holds the typed text and is kept after a failed save).
  - every player and every potential recipient is a row with role `checkbox`, accessible name containing the person's name, and `accessibilityState.checked` (+ `disabled` for players with `in_offer`). Players already in an offer show visible text `Already in an offer` (once per such player). Team players never appear as recipients (the fake already excludes them; the UI must not list them twice).
  - friendly messages are rendered in an element with role `alert`: validation texts contain `Select at least one player` (no player) and, for a bad charge, the digits `0` and `100` in this order (e.g. `Enter a charge from 0 to 100 euro with up to 2 decimals.`). Save/load failure: any `alert` text without server details. A failed load also shows a button `Try again` (and `Cancel`; no `Save offer`).
  - success: text containing `Offer saved` in the pop-up, form gone, `Call for replacement` and `Close` visible again. `Cancel` also returns to the pop-up.
  - the second press of `Save offer` while saving must not send a second request.

## Mapping
| AC | Test file | Test name | Type |
|---|---|---|---|
| AC-1 | req-80/replacementOffer.test.tsx | AC-1: ... play today / in the future has the button; past day has no such button | screen (3) |
| AC-2 | same | AC-2: form lists every player and each can be selected; Save with none -> message, nothing saved | screen (2) |
| AC-3 | same | AC-3: 8 accepted values (empty, 0, 0.00, 7, 12.5, 12,50, 100, 100.00); 8 rejected values (-1, -0.5, 100.01, 250, 1.234, 5,125, abc, 12abc); fix and save | screen (17) |
| AC-4 | same | AC-4: names only, no team player; select zero/one/several; not needed to save | screen (3) |
| AC-5 | same | AC-5: payload with team/date/players/charge/recipients; no charge + nobody; confirmation + form closes; double press | screen (4) |
| AC-6 | same | AC-6: player in offer disabled + marked, others selectable; external; nobody marked | screen (3) |
| AC-7 | same | AC-7: load failure (2 kinds) friendly + closable; Try again; save failure (3 kinds) friendly + entries kept; retry; close | screen (7) |
| AC-8 | same | AC-8: Cancel saves nothing and returns to pop-up; reopened form is empty; rpc only | screen (3) |

## Older tests changed
None. (Older pop-up tests of REQ-73 stay true; the full suite was run: all older tests pass.)

## Not automatable (manual checks)
- Server rules (AC-1 date, AC-3 charge, AC-6 duplicate player), RLS and the unique indexes: the fake backend does not run SQL. The owner checks them after applying the migration, as listed in the requirement (creator/owner-only read, non-member cannot create, duplicate player and play rejected).
- Accessibility on a phone: readable in portrait and landscape, scales with system text size, selection visible without colour.

## Mocks and fixtures
- `app/__tests__/helpers/offersMock.ts`: `offers` fake (wraps the REQ-73 `playsMock` backend) with `state.players`, `state.users`, `state.loadFails`, `state.saveFails` (`reject | error | duplicate`) and `saves()` (normalised call payloads).
- Fixed "today" 2026-06-15 (Monday, only `Date` faked); weekly team on Mondays: 06-08 past, 06-15 today, 06-22 future. Distinct names per person so queries match once.
