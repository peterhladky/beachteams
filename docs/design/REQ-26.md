# Design: REQ-26 Let a member log in with e-mail and password and log out

Status: draft   Risk: high   Requirement: #26

## 1. Context and goal
A registered member logs in with e-mail and password, stays logged in between app starts, reaches the tabs only when logged in, and logs out from the My profile tab (AC-1 to AC-8). Authentication is handled entirely by Supabase Auth; the app only calls it and reacts to the session. No new data is stored.

## 2. Options considered
| Option | Pros | Cons |
|---|---|---|
| A (chosen) | Expo Router `Stack.Protected` guards driven by a small session context fed by `supabase.auth` (`getSession`, `onAuthStateChange`). Guards are the documented Expo Router way (SDK 58 docs, "Authentication"); logout redirect is automatic. No new package. | Needs a session provider; first render waits for the stored session. |
| B | Manual `router.replace('/login')` checks in each screen | No provider | Easy to forget a screen, so access control is weak. Rejected. |

## 3. Decision
Option A. A `SessionProvider` at the root loads the saved session once (`getSupabase().auth.getSession()`), then subscribes to `onAuthStateChange`. The root `Stack` has two guarded groups: `Stack.Protected guard={!!session}` containing `(tabs)`, and `Stack.Protected guard={!session}` containing `login` (listed first, so it is the first screen) and `register`. With no session, any deep link or navigation to a tab path is redirected to the log-in screen (AC-7); with a saved session the app opens on the home tab without log-in (AC-7). Log-out calls `auth.signOut()`; the guard flips and the log-in screen shows (AC-8). Because the logged-out stack contains no tab screen, back gesture cannot return to tabs.

## 4. App changes
- Routes (thin): `app/src/app/login.tsx` renders `LoginForm`. `app/src/app/_layout.tsx` wraps in `SessionProvider` and defines the guards above. `register.tsx` and `(tabs)` stay unchanged apart from being inside the guards. `(tabs)/my-profile.tsx` renders the existing placeholder plus `LogoutButton`.
- `app/src/services/auth.ts`: `signIn(email, password)` returns `{ ok: true } | { ok: false, kind: 'credentials' | 'network' }`; `signOut()`; `getInitialSession()` / `subscribeToSession(cb)` thin wrappers. Supabase is loaded lazily with `require('../lib/supabase')` like `registration.ts`. Mapping: Supabase error with code `invalid_credentials` or `email_not_confirmed` (or status 400 on password sign-in) -> `credentials` (identical for both, AC-4); thrown/fetch errors, status 0, 5xx, 429 and any other error -> `network` (AC-5). Dev-only log of error code/message only, never e-mail or password (same helper style as registration).
- `app/src/hooks/useSession.tsx` (or `components/SessionProvider.tsx`): context `{ session, loading }`. While `loading`, the root renders a simple centered loading indicator instead of the `Stack` (no splash package needed), so guards never evaluate with an unknown session. If `getSession` fails, treat as no session (log-in screen).
- `app/src/components/LoginForm.tsx`: e-mail field (`keyboardType="email-address"`, `autoCapitalize="none"`), password field (`secureTextEntry` driven by a `showPassword` state, default hidden), a show/hide `Pressable` (`accessibilityRole="button"`, label "Show password"/"Hide password", plus `accessibilityState`), "Log in" button, message area (`accessibilityRole="alert"`), link under the fields `Link href="/register"` labelled "Register" with role link (AC-6). No username field. Fields keep values on failure. `submitting` flag disables the button and ignores a second press. On success nothing is navigated manually: the session change flips the guards and the anchor `(tabs)` opens on `index` (home tab; `unstable_settings.anchor = 'index'` already exists) (AC-3). To be safe the developer may call `router.replace('/')` after success.
- `app/src/components/LogoutButton.tsx`: button "Log out" opens `Alert.alert('Log out?', undefined, [{ text: 'Cancel', style: 'cancel' }, { text: 'Log out', style: 'destructive', onPress: signOut }])` (AC-8). If `signOut` fails (network), clear the local session anyway with `signOut({ scope: 'local' })`.
- `app/src/constants/authTexts.ts`: all new texts in one place (messages from AC-4 and AC-5, labels, alert), for later translation.
- State handling: loading (button "Logging in...", startup indicator), error (two fixed messages), empty (empty fields: do not call Supabase, show the AC-4 message; no new text invented), offline (AC-5 message, nothing queued). Fonts follow system size; `ScrollView` + `KeyboardAvoidingView` as in `RegistrationForm`.

## 5. Data and backend (Supabase)
- Tables / columns: none. No new tables, no migration.
- RLS: unchanged. Existing REQ-5 policies already require the `authenticated` role; a logged-in session makes them usable.
- Auth impact: uses existing e-mail/password provider with "Confirm e-mail" ON (set in REQ-5). Unconfirmed e-mails get `email_not_confirmed`, which the app hides behind the generic message. Session stored by supabase-js in AsyncStorage (already configured); `signOut` removes it. Note: the session token is in AsyncStorage (unencrypted app sandbox), which is the existing pattern; moving it to SecureStore would need a new package and is out of scope.
- Migration plan: not applicable.

## 6. Dependencies and permissions
- New packages: none (`expo-router`, `@supabase/supabase-js`, AsyncStorage, `react-native` Alert are installed).
- New app permissions: none.

## 7. Threats and mitigations
- Password exposure: passed only to `signInWithPassword`, never stored in state beyond the input, never logged or put in error text; hidden by default.
- User enumeration: unconfirmed and wrong-credential failures map to one identical message; the message never names the field. (Registration still reveals taken e-mails, accepted in REQ-5.)
- Broken access control: client guards are UX only; real protection is RLS on every table (unchanged). Guard is placed in the root navigator, so every route, including deep links, is covered.
- Brute force/abuse: left to Supabase rate limits (429 shows the AC-5 message); no app lockout, per requirement.
- Stale session after logout: `signOut` clears storage; local scope fallback if offline. Back navigation cannot reach tabs because they are unmounted by the guard.
- Secrets: public publishable key only.

## 8. Test strategy hints (for the Test Designer)
- Mock `../lib/supabase` `getSupabase` to return `{ auth: { signInWithPassword, signOut, getSession, onAuthStateChange } }` (`onAuthStateChange` returns `{ data: { subscription: { unsubscribe } } }`). Do not touch real Supabase.
- Screen tests of `LoginForm`: AC-1 (fields and button, no username), AC-2 (`secureTextEntry` true, toggles on and off via the control), AC-3 (`signInWithPassword` called once with e-mail and password; success), AC-4 (resolves error `invalid_credentials` and `email_not_confirmed` -> exact same text), AC-5 (rejects, or error with status 500 -> text shown, values kept), AC-6 (link to `/register`), accessibility labels/roles.
- Router-level tests with `renderRouter` from `expo-router/testing-library` against `src/app`: AC-7 (no session: path `/my-teams` shows log-in; session from `getSession`: starts on home tab) and AC-3 (after success home tab). If this proves awkward, test `RootLayout` with a mocked session.
- AC-8: render `my-profile`, press "Log out", spy `Alert.alert`; invoke the Cancel button -> `signOut` not called; invoke Log out -> `signOut` called and log-in screen shown.
- Manual checks (phone): reopen app stays logged in; back gesture after logout; app-switcher preview.

## 9. Rollout and rollback
Ships as one app PR, no human backend step. Rollback: revert the PR; no data was changed. Members who logged in simply have a stored session that the old app ignores; it expires or is removed by reinstalling.

## 10. Open questions
None
