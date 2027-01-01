# Test plan REQ-87

## Public surface the Developer must provide
- `app/src/services/replacementOffers.ts`:
  - `listCancellableOffers(teamId, date)` -> `rpc('play_cancellable_offers', { p_team, p_play_date })`, returns `{ ok: true, offers: { id, playerNames }[] } | { ok: false }`; rows are `{ offer_id, player_names }`; `null` data = no offers.
  - `cancelOffer(offerId, note: string | null)` -> `rpc('cancel_replacement_offer', { p_offer, p_note })`, returns `{ ok: true } | { ok: false }` (also on a thrown error); never a server message.
  - `MyOffer` gains `cancelled: boolean` (default `false`) and `cancelNote: string | null` (default `null`), mapped from `cancelled` and `cancel_note` of `my_replacement_offers`.
- Expanded play (`PlayDayDetails`, used in the Month day section and the Day tab): per offer returned by `listCancellableOffers` a button, `testID="cancel-offer-<offerId>"`, role button, accessible name and text "Cancel offer". Nothing is shown for a past day or a replacement-only play, and no server details on a load failure. After a successful cancel the offers and the replacements of the play are loaded again.
- Confirmation: a `Modal` whose content root has `testID="cancel-offer-modal"`, containing the text "Cancel this offer?", a `TextInput` with accessible label "Reason or apology (optional)" and `maxLength={200}` (controlled: `value` holds the typed text), and the buttons (role button) "Cancel offer" and "Keep offer". On failure a text with `accessibilityRole="alert"` inside the modal: **"Could not cancel the offer. Please try again."**; the modal stays open and the note is kept. "Keep offer" only closes. A second press while the request runs sends nothing.
- `ReplacementOfferCard` for `cancelled: true`: text "Cancelled", the note (if any) as a text after it, red colour (a hex like `#B00020` as border, text or background colour on the card or on the "Cancelled" text), no buttons, no "N of M places taken".
- Supabase: only `rpc`; migration file (any name, exactly one) defines `public.cancel_replacement_offer`, `public.play_cancellable_offers` and replaces `my_replacement_offers`, `play_replacements`, `my_plays`, `holds_replacement_place`, `replacement_offer_players` as in `docs/design/REQ-87.md`.

## Mapping
| AC | Test file | Test name | Type |
|---|---|---|---|
| AC-1 | cancelOffer.test.tsx | AC-1: the creator or team owner sees a "Cancel offer" button ... / today / every offer / nobody else / past day / replacement-only play / Day tab / failing list | screen |
| AC-1 | cancelService.test.ts | AC-1: listCancellableOffers ... (2 tests); migration: security definer, grants, creator/owner, past day | unit |
| AC-2 | cancelOffer.test.tsx | AC-2: tapping "Cancel offer" asks ...; "Keep offer" closes ... | screen |
| AC-3 | cancelOffer.test.tsx | AC-3: one request with trimmed note; empty / blank note = null; second press sends nothing; other offer keeps its button | screen |
| AC-3 | cancelService.test.ts | AC-3: cancelOffer calls ...; no note is null; migration: row lock, already cancelled | unit |
| AC-4 | cancelOffer.test.tsx | AC-4: request fails (server error, no network) ...; "Keep offer" after failure | screen |
| AC-4 | cancelService.test.ts | AC-4: error or thrown error is `{ ok: false }` | unit |
| AC-5 | myReplacementsCancelled.test.tsx | AC-5: "Cancelled", note line, no note, red, open offer unchanged | screen |
| AC-5 | cancelService.test.ts | AC-5: listMyReplacementOffers maps ...; migration columns and note limit | unit |
| AC-6 | myReplacementsCancelled.test.tsx | AC-6: only the offers the server returns are shown | screen |
| AC-6 | cancelService.test.ts | migration: cancelled offer only with a held place | unit |
| AC-7 | cancelOffer.test.tsx | AC-7: after cancelling, "(R)" entry is gone | screen |
| AC-7 | cancelService.test.ts | migration: `cancelled_at is null` in pop-up, calendar, holder functions | unit |
| AC-8 | cancelOffer.test.tsx | AC-8: after cancelling, players are not "Already in an offer" and a new offer can be saved | screen |
| AC-8 | cancelService.test.ts | migration: partial unique indexes, players released | unit |

Shared mock: `app/__tests__/helpers/playsMock.ts` now also answers `play_cancellable_offers` and `cancel_replacement_offer` (see below).

## Older tests changed
None. Searched `app/__tests__/acceptance/` for REQ-80 AC-6, REQ-81 AC-1/AC-3, REQ-82 AC-1/AC-5 and REQ-83 AC-1/AC-9; these tests only use non-cancelled offers, so a correct implementation does not break them (full suite: only the new REQ-87 tests fail). The shared mock now answers the new `play_cancellable_offers` call with an empty list, so the extra call on every expanded play does not add an error message to older tests. If a REQ-87 implementation still breaks one, it is left to the test repair.

## Not automatable (manual checks)
- Server rules with three real accounts (creator and team owner may cancel, others may not; no second cancel; 200-character limit on the server; applicants see the note, recipients without a place and teammates do not; a new offer for the same players). The migration text tests only check that the rules are written down.
- AC-7, the Play calendar part: the play disappearing from the holder's calendar is decided by `my_plays` on the server; the app shows what it returns. Checked by a human with a real account after the migration.
- Red colour and "Cancelled" readable (contrast, not colour alone) on iPhone and Android at large text size.
- Slovak texts of the new buttons are not tested (an assumption in the issue, not a criterion).

## Mocks and fixtures
- `playsMock.state.cancellable['<team>|<date>']` = `[{ offer_id, player_names }]`; `cancellableFails`, `cancelFails` (`'error'` | `'reject'`), `cancelGate` (a promise the cancel call waits for), `onCancelled(offerId)` (lets a test change the next server answers). A successful `cancel_replacement_offer` removes the offer from `cancellable`.
- My replacements tests replace `my_replacement_offers` rows with `cancelled` and `cancel_note`.
- "Today" is fixed to 2026-06-15 (only `Date` is faked).
