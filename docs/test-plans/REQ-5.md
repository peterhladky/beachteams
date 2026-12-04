# Test plan REQ-5
## Public surface the Developer must provide
Use **relative imports** inside `app/src` for anything the tests mock (`../lib/supabase`): jest has no `@/` alias configured, and `jest.mock` of the Supabase module only works if the code resolves the same file.

- `app/src/lib/registrationValidation.ts` exports `validateRegistration(input)`; input `{ username, email, phone, password, repeatPassword, consent: boolean }`; returns `Partial<Record<'username'|'email'|'phone'|'password'|'repeatPassword'|'consent', string>>` (empty object when valid). Messages:
  - password: only the first unmet rule, containing `8` (length), `capital`, `small`, `number` or `special` respectively
  - repeatPassword: contains "passwords do not match"
  - consent: contains "data-protection" and "accept"
  - other fields: any non-empty text
- `app/src/components/RegistrationForm.tsx` exports named `RegistrationForm` (no props). It calls `getSupabase()` from `app/src/lib/supabase.ts` (directly or through `src/services/registration.ts`) and uses only `getSupabase().rpc('username_available', { name })` and `getSupabase().auth.signUp({ email, password, options: { data: { username, phone, consent: true } } })`.
  - Inputs, accessible labels exactly: `Username`, `E-mail`, `Phone number`, `Password`, `Repeat password` (the two password inputs have `secureTextEntry`).
  - Consent: `Pressable` with role `checkbox` and `accessibilityState.checked`; its text in an element with `testID="consent-text"` that names the "phone number".
  - Button: role `button`, accessible name `Register` (may show "Registering..." while in progress), disabled while a request runs.
  - Field errors: element `testID="error-<field>"` for `username`, `email`, `phone`, `password`, `repeatPassword`, `consent`, shown next to the field. Texts: password rules as above; "passwords do not match"; consent message with "data-protection"; taken username contains "different username" (shown in `error-username`, or anywhere); taken e-mail contains "different e-mail".
  - Form-level message element `testID="form-message"` for the network/server error (AC-8). It never contains the password.
  - Success message (AC-1) contains "confirmation e-mail" and says the e-mail must be confirmed "before logging in" (regex `before (you )?(can )?log(ging)? in`), e.g. "We sent a confirmation e-mail. Please confirm your e-mail before logging in."
  - Phone is sent to `signUp` as typed after trimming; the tests only send a phone without spaces for the exact-payload check. Username is sent trimmed.
  - Taken e-mail is detected by `signUp` returning `data.user.identities` of length 0; a Supabase `error` object or a thrown error is the AC-8 error.
- Route `app/src/app/register.tsx` renders `RegistrationForm` (reachable at `/register`).

## Mapping
| AC | Test file | Test name | Type |
|---|---|---|---|
| AC-1 | registrationForm.test.tsx | AC-1: valid input creates the account ... confirmation message | screen |
| AC-1 | registrationForm.test.tsx | AC-1: the username availability is checked ... | screen |
| AC-1 | registrationValidation.test.ts | AC-1: valid input produces no messages | unit |
| AC-1 | registerRoute.test.tsx | AC-1: the path /register shows the registration screen | route |
| AC-2 | registrationForm.test.tsx | AC-2: a password %s ... (5 rules) | screen |
| AC-2 | registrationValidation.test.ts | AC-2: ... (6 tests) | unit |
| AC-3 | both | AC-3: ... | screen + unit |
| AC-4 | both | AC-4: ... (no consent; checkbox toggles) | screen + unit |
| AC-5 | registrationForm.test.tsx | AC-5: a username that already exists ... | screen |
| AC-6 | registrationForm.test.tsx | AC-6: an e-mail that is already registered ... | screen |
| AC-7 | both | AC-7: empty/short/long username, e-mail, phone, boundaries | screen + unit |
| AC-8 | registrationForm.test.tsx | AC-8: rejected / server error / username-check failure / disabled button / double tap | screen |

## Not automatable (manual checks)
- Username uniqueness "ignoring upper/lower case" (AC-5) is enforced by the database (`lower(username)` unique index and RPC). Jest only checks the app reaction to `username_available` returning false. A human checks on the real project that "Anna" and "anna" collide.
- Account really created, hashed password, confirmation e-mail arrives, RLS and trigger (consent time stored by the database): needs the real Supabase project (reviewer reads the SQL).
- Password fields show dots on real iOS/Android, readable consent text with large system fonts, screen-reader announcement of errors.
- "Other entered values are kept" is checked by display values; password visibility is not toggled in this requirement.

## Mocks and fixtures
- `../../../src/lib/supabase` is mocked: `getSupabase()` returns `{ auth: { signUp }, rpc }` with jest.fn mocks. Default: `rpc` resolves `{ data: true }`, `signUp` resolves `{ data: { user: { identities: [{}] } }, error: null }`.
- Fixture user: `anna_b`, `anna@example.com`, `+421900123456`, password `Sandy#Beach1`. No timers, no network.
