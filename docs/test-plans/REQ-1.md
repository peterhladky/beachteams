# Test plan REQ-1
## Public surface the Developer must provide
- `app/src/services/plays.ts`: named export `fetchUpcomingPlays(now?: Date): Promise<Play[]>`. Uses `getSupabase().from('plays')` (columns `id, starts_at, length_minutes, venue, court`). Returns `{ id, startsAt: Date, lengthMinutes, venue, court: string | null }`. Rejects on a Supabase `error` or a rejected request. Itself filters (start > now and <= now + 21 days, boundary inclusive at +21d), sorts ascending and keeps 50.
- `app/src/components/PlaysScreen.tsx`: **default export** `PlaysScreen` (no props). Loads on mount, retries on "Try again".
- `app/src/app/plays.tsx`: default export route that renders `PlaysScreen`.
- `app/src/app/index.tsx` (home): an element with role `link` or `button` and accessibility label/name `Upcoming plays`; pressing it navigates to `/plays` (`Link href="/plays"` or `router.push('/plays')` from `expo-router`).
- Each play row has `testID="play-item"` and contains these texts (in any `Text` nodes inside the row): venue; `"{n} min"` (e.g. `90 min`); `Court {court}` only when court is non-blank; the local date and local time. Accepted date/time formats: any of the `toLocaleDateString` / `toLocaleTimeString` variants listed in `app/__tests__/helpers/playsTestKit.ts` (`localDateCandidates`, `localTimeCandidates`), e.g. `toLocaleDateString([], {weekday:'short', day:'numeric', month:'short'})` and `toLocaleTimeString([], {hour:'numeric', minute:'2-digit'})`.
- Loading: `ActivityIndicator` with `accessibilityLabel="Loading plays"`.
- Empty text `No plays planned yet.`; error text containing `Could not load your plays`; button role, name `Try again`.
- The success state has no buttons/links at all (AC-10); the "Try again" button only appears in the error state.
## Mapping
| AC | Test file | Test name | Type |
|---|---|---|---|
| AC-1 | acceptance/req-1/plays-list.test.tsx | AC-1: each upcoming play shows date, local time, "90 min", venue and court number | screen |
| AC-1 | same | AC-1: the service maps a row to a Play and queries the plays table | unit |
| AC-2 | same | AC-2: plays that already started or start more than 21 days from now are not shown | screen |
| AC-2 | same | AC-2: the service excludes started, "now" and beyond-21-days plays, keeps the 21-day boundary | unit |
| AC-3 | same | AC-3: plays are ordered by start time, earliest first (screen + service) | screen/unit |
| AC-4 | same | AC-4: with more than 50 upcoming plays only the 50 earliest are shown (service + screen) | unit/screen |
| AC-5 | same | AC-5: a play without a court number is shown with no empty, "null" or "undefined" court text | screen |
| AC-6 | same | AC-6: ... "No plays planned yet." (2 tests) | screen |
| AC-7 | same | AC-7: failed load + retry success; network failure; retry fails again; service throws | screen/unit |
| AC-8 | same | AC-8: loading indicator only; disappears after load | screen |
| AC-9 | same | AC-9: pressing the plays entry on the home screen opens the plays list; /plays route renders list | screen |
| AC-10 | same | AC-10: the plays list offers no control to add, edit or delete a play | screen |
## Not automatable (manual checks)
- Times match the phone's local time zone on a real iOS/Android phone (tests only pin `Asia/Kolkata` in Jest): add a play for tomorrow in the Supabase dashboard and compare.
- Airplane mode shows "Could not load your plays" and "Try again" (simulated in tests by a rejected request).
- RLS (anon read-only, no writes) is a backend property, checked by a human reviewing the migration; not testable in Jest.
- Text scaling / accessibility contrast: check on a phone.
## Mocks and fixtures
- `app/__tests__/helpers/playsTestKit.ts`: fake chainable Supabase query builder (any method chains; awaiting resolves queued rows/error/rejection/pending), `playRow` factory, date/time format candidates.
- `getSupabase` mocked at `src/lib/supabase`; `expo-router` mocked (`Link`, `router.push`, `Stack.Screen`) with navigation recorded in a `push` mock.
- Dates are relative to the real clock with day-sized margins (screen tests) or a fixed `now` argument (service tests); no timers.
