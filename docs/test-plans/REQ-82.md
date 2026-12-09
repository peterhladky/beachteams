# Test plan REQ-82

## Public surface the Developer must provide
- Data access through `getSupabase().rpc(...)` only (no `from`):
  - `my_replacement_offers` (no arguments) rows gain `places_total: number`, `places_taken: number`, `i_hold_place: boolean` (snake_case, see `docs/design/REQ-82.md`).
  - `apply_for_replacement_offer` called with `{ p_offer: <offer_id> }`; answer `data: 'applied'` or `'full'`; `error` set or a rejected promise = failure.
  - `withdraw_replacement_application` called with `{ p_offer: <offer_id> }`; `error` or rejection = failure.
- Card (`offer-card-<offer_id>`): visible text `K of N places taken` (e.g. `1 of 3 places taken`); if I hold no place and K < N a button with accessible name exactly `Apply`; if `i_hold_place`: text `You have a place` and a button named `Take back my application` (no `Apply`); a full offer without my place has no `Apply` button.
- Confirmation: `Alert.alert(title, message, buttons)`; title + message together contain `Apply for this offer?` and `Charge: <amount> EUR` (formatted like the card, e.g. `12.50 EUR`) or `Charge: No charge`; buttons with text exactly `Apply` and `Cancel`. Nothing is sent before `Apply` is pressed in the alert.
- Taking back needs no confirmation (the criterion says tapping it frees the place).
- After apply (`applied` or `full`) and after withdraw the list is reloaded via `my_replacement_offers`; counts and holder state come from that answer.
- Messages (visible text, no server details): `This offer is already full.`, `Could not apply. Please try again.`, `Could not take back your application. Please try again.`
- While a request runs a second press must not send a second request.

## Mapping
| AC | Test file | Test name | Type |
|---|---|---|---|
| AC-1 | req-82/applyForOffer.test.tsx | AC-1: a card with K of N places taken ... | screen |
| AC-1 | same | AC-1: the count is shown per card | screen |
| AC-1 | same | AC-1: a full offer without my place gets no "Apply" button | screen |
| AC-2 | same | AC-2: tapping "Apply" asks ... (amount) / "Charge: No charge" / "Cancel" closes | screen |
| AC-3 | same | AC-3: confirming applies for that offer once ... | screen |
| AC-4 | same | AC-4: when the server says the offer is already full ... | screen |
| AC-5 | same | AC-5: a full offer in which I hold a place is shown ... (client side only) | screen |
| AC-6 | same | AC-6: "Take back my application" frees my place ... apply again | screen |
| AC-7 | same | AC-7: applying / taking back fails (server error, network failure); no second request while running | screen |
| AC-8 | same | AC-8: cards show only how many places are taken ... | screen |

## Older tests changed
- `app/__tests__/acceptance/req-81/myReplacements.test.tsx`, REQ-81 AC-8 (listed as replaced). Before: "the tab has no apply button and no pull-to-refresh" (queried button `/appl(y|ication)|join|accept/` and text `/^apply/`). Now: "the tab has no pull-to-refresh", plus no `join|accept` button; apply assertions removed. The row helper also gets the new fields `places_total: 2, places_taken: 0, i_hold_place: false` (setup only). REQ-81 AC-1/AC-2 (full offers hidden for non-holders) are server-side and had no client assertion, so nothing else changed.

## Not automatable (manual checks)
- AC-5 (server side) and the access rules (first come first served under a race, once per offer, only recipients, past play / inactive team / owner / team member refused): rules in SQL; a human checks with two or three real accounts after applying the migration, as listed in the requirement.
- Screen reader names and large text: check with VoiceOver/TalkBack.

## Mocks and fixtures
- `src/lib/supabase` mocked: a small in-test fake server (rows, apply, withdraw) with per-test failure/never-answering replies; other rpc/auth by `helpers/offersMock`. `Alert.alert` is a spy; the alert button's `onPress` is invoked to confirm. No network, no timers.
