# Test plan REQ-81

## Public surface the Developer must provide
- The route `/my-replacements` (existing file `app/src/app/(tabs)/my-replacements.tsx`) renders the offers; the title "My replacements" stays.
- Data access only through `getSupabase().rpc('my_replacement_offers')` called with **no arguments** (the test checks `rpc('my_replacement_offers', undefined)`); no `from(...)` calls. Row shape (snake_case, as in `docs/design/REQ-81.md`): `offer_id, play_date (YYYY-MM-DD), charge (number | null), season ('summer'|'winter'), year, place, court, start_time, end_time ('HH:MM:SS'), players: [{ name, is_owner, is_external, needs_replacement }]`. Rows are shown in the order returned.
- A failing call (`error` returned or promise rejected) is the error state; the list reloads on every focus of the tab.
- testIDs: card `offer-card-<offer_id>`; every player row inside a card `offer-player-<offer_id>-<index>` (index in displayed order; the row contains the player name as its own text and, if needed, the text `Needs replacement`).
- Card texts: team name shown as the season label (e.g. "Team S/26", test matches `S/26`); location `place/court` (e.g. `Alpha Beach/3`); date containing day, month and year (`2026-06-22`, `22.06.2026`, `22. Jun 2026`... are accepted); time `18:00 - 20:00`; charge `<amount> EUR` (or `€`), or exactly `No charge`.
- Mark text for a player needing a replacement: exactly `Needs replacement` (visible text, also read by screen readers).
- Loading: `ActivityIndicator` with accessibilityLabel `Loading replacement offers`.
- Empty text exactly `No replacement offers for you right now.`
- Error: friendly text without server details, and a button with accessible name `Try again`.
- No button named apply/join/accept, no RefreshControl / `refreshControl` prop.

## Mapping
| AC | Test file | Test name | Type |
|---|---|---|---|
| AC-1 | req-81/myReplacements.test.tsx | AC-1: shows the offers the server returns for me ... without parameters | screen |
| AC-3 | same | AC-3: an offer is shown only if the server returned it ... | screen |
| AC-4 | same | AC-4: the card shows team name, location, date, times, charge | screen |
| AC-4 | same | AC-4: "No charge" is shown when there is no charge | screen |
| AC-4 | same | AC-4: players are listed owner first ... external by name | screen |
| AC-4 | same | AC-4: each player who needs a replacement carries ... "Needs replacement" | screen |
| AC-5 | same | AC-5: offers are listed in the order the server returns them | screen |
| AC-6 | same | AC-6: no e-mail, WhatsApp or other contact data is displayed ... | screen |
| AC-7 | same | AC-7: while loading ... / empty text / when loading fails (server error, network failure) + retry | screen |
| AC-8 | same | AC-8: leaving the tab and opening again loads again; no apply button, no pull-to-refresh | screen |

## Older tests changed
- `app/__tests__/acceptance/req-6/tabs.test.tsx`, REQ-6 AC-5 ("no text other than the screen name and the tab labels is shown"). Before: looped over `['My replacements']` and allowed only the title and tab labels. Now (REQ-81 replaces this criterion): My replacements only has its title checked (`titleOf('My replacements')`); the allow-list loop is left in place over an empty list because no placeholder screen is left (My profile has a Log out button). Nothing else changed; all other REQ-6 tests pass unchanged (the tab shows the error state when the mocked Supabase client has no `rpc`, which keeps the title visible).

## Not automatable (manual checks)
- AC-1, AC-2, AC-3 (server side), AC-5 (today-or-later in Slovakia time, soonest first) and AC-6 (inactive teams excluded, no contact data requested): these rules live in the SQL function `my_replacement_offers()`, which the tests cannot run. The app tests only prove that the app calls it without parameters, shows what it returns, and never queries tables. A human checks with two or three real accounts after applying the migration (see "Manual checks" in the requirement): recipient-less offer visible to a non-team account and not to a teammate/owner; offer with chosen recipients visible only to them; past plays and inactive teams not listed.
- AC-4 screen-reader text and dynamic type: check on a phone with VoiceOver/TalkBack that "Needs replacement" is read, and that long names stay readable at large text size.

## Mocks and fixtures
- Supabase client mocked at `src/lib/supabase`; `rpc('my_replacement_offers')` served by a per-test handler, other rpc calls and auth by the shared `helpers/offersMock` fake. No network, no timers. Seeded offers differ in id, place and date.
