# Test plan REQ-26

## Public surface the Developer must provide
- Tests render the real route tree with `renderRouter('./src/app')` (start URL `/` unless stated) and mock only `app/src/lib/supabase` (`getSupabase()` returns `{ auth }`).
- Supabase calls the code must use (the only ones the mock offers): `auth.getSession()`, `auth.onAuthStateChange(cb)` (returns `{ data: { subscription: { unsubscribe } } }`), `auth.signInWithPassword({ email, password })`, `auth.signOut(...)`. Sign-in/out must be reflected via `getSession` at start and the `onAuthStateChange` callback afterwards (the mock fires `SIGNED_IN` / `SIGNED_OUT`).
- Routes: `login.tsx` (log-in screen, first screen when logged out), `register.tsx` (stays reachable when logged out), `(tabs)` only when logged in (Expo Router `Stack.Protected` guards in root `_layout.tsx`). Opening `/my-teams`, `/my-profile`, `/my-replacements` without a session must show the log-in screen.
- Log-in screen (all queried with `hidden: true`):
  - e-mail input: accessibility label exactly `E-mail` (the tests use `getByLabelText('E-mail')`, `props.value` must hold the typed text, so it is a controlled `TextInput`).
  - password input: label exactly `Password`, controlled `value`, `secureTextEntry` true by default, falsy when shown.
  - show/hide control: role `button`, accessible name `Show password`; after pressing it, name `Hide password` (and vice versa).
  - log-in button: role `button`, name `Log in`.
  - message area: plain `Text` with the exact message (AC-4: `The combination of e-mail and password is not correct.`; AC-5: `Could not log in. Check your connection and try again.`). Only one of the two is ever shown.
  - registration link: role `link`, name `Register`, to `/register`. The registration screen is recognised by its field labelled `Username` (REQ-5).
  - no field/label/placeholder matching /user ?name/i on the log-in screen; no tab bar there.
- Error mapping: Supabase `error.code` `invalid_credentials` or `email_not_confirmed` -> AC-4 message (identical). Rejected promise or any other error (for example status 500) -> AC-5 message, field values kept. Message must not contain the word "confirm".
- Success: home tab (`Play calendar`, tab with `accessibilityState.selected === true`) is shown and the log-in screen is gone.
- Log-out: `My profile` tab shows a button with role `button`, name `Log out`. Pressing it calls `Alert.alert('Log out?', <any message>, buttons)` once; `buttons` texts are exactly `['Cancel', 'Log out']`, the first has `style: 'cancel'`. Cancel `onPress` (or none) must not call `auth.signOut`. Log out `onPress` must call `auth.signOut` once; the log-in screen then shows and no tab is present.
- Shared mock: `app/__tests__/helpers/authMock.ts` (test-only).

## Mapping
| AC | Test file | Test name | Type |
|---|---|---|---|
| AC-1 | req-26/login.test.tsx | AC-1: with no saved session the first screen is the log-in screen... | screen |
| AC-1 | req-26/login.test.tsx | AC-1: there is no username field and no tab bar... | screen |
| AC-2 | req-26/login.test.tsx | AC-2: the password field hides its characters... | screen |
| AC-2 | req-26/login.test.tsx | AC-2: the show-password control makes the characters readable... | screen |
| AC-3 | req-26/login.test.tsx | AC-3: a successful sign-in calls Supabase once... shows the home tab | screen |
| AC-4 | req-26/login.test.tsx | AC-4: wrong credentials show the one message... | screen |
| AC-4 | req-26/login.test.tsx | AC-4: an unconfirmed e-mail shows exactly the same message... | screen |
| AC-5 | req-26/login.test.tsx | AC-5: a network failure shows ... keeps both field values | screen |
| AC-5 | req-26/login.test.tsx | AC-5: a server error (status 500) shows the same connection message... | screen |
| AC-6 | req-26/login.test.tsx | AC-6: a link to the registration screen is shown and opens... | screen |
| AC-7 | req-26/login.test.tsx | AC-7: with no session, opening a tab path shows the log-in screen instead | route |
| AC-7 | req-26/login.test.tsx | AC-7: with no session the registration screen can still be opened directly | route |
| AC-7 | req-26/login.test.tsx | AC-7: with a saved session the app starts on the home tab... | route |
| AC-8 | req-26/logout.test.tsx | AC-8: the My profile tab has a "Log out" button; ... asks "Log out?" | screen |
| AC-8 | req-26/logout.test.tsx | AC-8: choosing Cancel keeps the member logged in | screen |
| AC-8 | req-26/logout.test.tsx | AC-8: choosing Log out ends the session and shows the log-in screen | screen |

## Not automatable (manual checks)
- Session kept between real app starts: close and reopen the app on a phone after logging in; still logged in (jest only fakes `getSession`).
- Back gesture (Android) / swipe-back (iOS) after logging out does not return to a tab screen.
- Password not visible in the app-switcher preview while hidden.
- Accessibility beyond labels/roles (dynamic text size, contrast): check on a phone with large system text.
- Password never logged or stored: reviewed in code review, not asserted in tests.

## Mocks and fixtures
- `app/src/lib/supabase` mocked at module boundary with `createAuthMock()` (`__tests__/helpers/authMock.ts`); `Alert.alert` spied. No network, timers or real Supabase.
- Known impact on existing tests: once the guards exist, the REQ-5 `registerRoute` test still works (register stays reachable, but it only mocks `signUp`/`rpc`, so `auth.getSession`/`onAuthStateChange` would be missing) and the REQ-6 `tabs.test.tsx` renders `/` without any session or Supabase mock, so it would land on the log-in screen. Those acceptance tests are read-only for the Developer and outside my allowed paths. A human must decide how they get updated (for example the Test Designer re-run for REQ-6/REQ-5 with a session mock). Flagged in the issue comment.
- Expected state now: all 16 tests fail (no log-in screen / no Log out button / no guard).
