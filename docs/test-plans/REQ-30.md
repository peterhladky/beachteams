# Test plan REQ-30
## Public surface the Developer must provide
- `app/src/components/RegistrationForm.tsx` (existing export `RegistrationForm`). Only add props, keep labels `E-mail`, `Password`, `Repeat password` unchanged:
  - E-mail field: `autoComplete="email"`, `textContentType="emailAddress"`.
  - Password field: `autoComplete="new-password"`, `textContentType="newPassword"` (stays `secureTextEntry`).
  - Repeat-password field: `autoComplete="new-password"`, `textContentType="newPassword"` (stays `secureTextEntry`).
- `app/src/components/LoginForm.tsx`: no change. Hints stay `email` / `username` and `current-password` / `password`.
- No new packages, no storage writes by the app (AsyncStorage `setItem` must not be called by app code).

## Mapping
| AC | Test file | Test name | Type |
|---|---|---|---|
| AC-1 | req-30/registrationAutofill.test.tsx | AC-1: the registration e-mail field declares an e-mail autofill hint | screen (fails now) |
| AC-2 | req-30/registrationAutofill.test.tsx | AC-2: ... password field declares a new-password autofill hint | screen (fails now) |
| AC-3 | req-30/registrationAutofill.test.tsx | AC-3: ... repeat-password field declares a new-password autofill hint | screen (fails now) |
| AC-4 | req-30/loginAutofill.test.tsx | AC-4: the log-in e-mail field declares ... current-password hint | screen (regression lock, passes now) |
| AC-5 | req-30/loginAutofill.test.tsx | AC-5: after the password manager fills ... until "Log in" is tapped | screen (regression lock, passes now) |
| AC-6 | req-30/registrationAutofill.test.tsx | AC-6: after the password manager fills ... until "Register" is tapped | screen (regression lock, passes now) |
| AC-7 | req-30/loginAutofill.test.tsx | AC-7: after log-out the log-in screen has empty ... nothing to the phone storage | screen through router (regression lock, passes now) |
| AC-8 | existing `req-5` and `req-26` acceptance tests | unchanged | no new test |

AC-4 to AC-7 describe behaviour that already exists, so they pass now. They protect it against regressions. Only AC-1 to AC-3 are expected to fail before the change.

## Not automatable (manual checks)
- Whether the OS password manager actually offers to save or fill (iOS and Android). A human checks it on a phone as listed in the requirement's "Manual checks". The tests only check the declared hints.
- AC-8 is covered by running the existing req-5 and req-26 suites (`npm --prefix app run test`), not by a new test.

## Mocks and fixtures
- `../../../src/lib/supabase` mocked at module boundary (`getSupabase`). Registration uses `{ auth: { signUp }, rpc }`. Log-in uses `createAuthMock()` from `app/__tests__/helpers/authMock.ts`.
- AsyncStorage uses the global mock from `jest.setup.js`. The test spies on `setItem`. Because Supabase is mocked, any write would come from app code.
- The password-manager fill is simulated with `fireEvent.changeText`.
