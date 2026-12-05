# Design: REQ-30 Let the phone's password manager fill e-mail and password

Status: draft   Risk: high   Requirement: #30

## 1. Context and goal
The registration and log-in screens declare the standard autofill hints so the phone's OS password manager can save and prefill the e-mail and password (AC-1 to AC-6). The app stores nothing of its own (AC-7) and the existing behaviour of #5 and #26 stays unchanged (AC-8). Biometric login is out of scope.

## 2. Options considered
| Option | Pros | Cons |
|---|---|---|
| A (chosen) | Only add the built-in React Native `TextInput` props `autoComplete` (Android and iOS) and `textContentType` (iOS) to the registration fields; keep and lock in the log-in hints. No package, no permission, no stored data. | Whether the manager offers save or fill depends on the phone, so it is a manual check. |
| B | Store the e-mail in the app (AsyncStorage or SecureStore) and prefill it. | New personal data on the phone, needs a package for secure storage, and the owner ruled it out. Rejected. |

## 3. Decision
Option A. `TextInput` is core React Native (0.88.1, Expo SDK 58). The props `autoComplete` (`email`, `new-password`, `current-password`) and iOS `textContentType` (`emailAddress`, `username`, `newPassword`, `password`) are documented there. Prefill is done by the OS writing into the field, which triggers `onChangeText`. Submitting stays tied to the existing "Register" and "Log in" buttons only, so no auto-submit exists or is added (AC-5, AC-6).

## 4. App changes
- Screens / routes / navigation: none changed.
- `app/src/components/RegistrationForm.tsx` (only these props are added, nothing else):
  - E-mail field: `autoComplete="email"`, `textContentType="emailAddress"` (AC-1).
  - Password field: `autoComplete="new-password"`, `textContentType="newPassword"` (AC-2).
  - Repeat-password field: `autoComplete="new-password"`, `textContentType="newPassword"` (AC-3).
  - Username and phone fields: unchanged (no new fields or texts).
- `app/src/components/LoginForm.tsx`: no code change expected. It already has the e-mail field (`autoComplete="email"`, `textContentType="username"`) and the password field (`autoComplete="current-password"`, `textContentType="password"`) (AC-4). Tests lock these in. Developer must not change them, or touch labels, roles, masking, validation or messages (AC-8).
- AC-7: no code needed. Fields are plain `useState('')` and the log-in screen is unmounted while the member is logged in (it sits in the `!session` guard of the root `Stack`), so it starts empty after log-out. The app writes nothing to storage; no new storage code is added. The only existing storage is the Supabase session, which `signOut` removes.
- State handling: unchanged (loading, error and offline behaviour of #5 and #26 stay as they are; autofill works without network).

## 5. Data and backend (Supabase)
- Tables / columns: none. No migration.
- Row Level Security: unchanged; no table is added or changed.
- Storage buckets, auth impact: none. Passwords go to `signInWithPassword` / sign-up exactly as today.
- Migration plan: not applicable.

## 6. Dependencies and permissions
- New packages: none.
- New app permissions: none. No `app.json` change is planned. Note for the owner: on iOS, the "offer to save password" prompt in a real build can depend on an associated-domains setup; this is not needed for prefill and is not part of this requirement. If a phone does not offer saving, record it in the manual checks and open a follow-up rather than adding permissions or config here.

## 7. Threats and mitigations
- Information disclosure: the password stays masked (`secureTextEntry` unchanged) and is never logged or stored by the app. Saving is done by the OS password manager outside the app.
- Unintended submit with prefilled data: no auto-submit; only the buttons submit (AC-5, AC-6).
- Wrong hints leading the manager to save the wrong value (for example the username field being taken as the account name on iOS): low impact, only a convenience issue. It is covered by the manual checks.
- Local storage of credentials: none added (AC-7). Existing session storage is unchanged.
- Broken access control / abuse: not affected; RLS and Supabase rate limits are unchanged.

## 8. Test strategy hints (for the Test Designer)
- Screen tests with `@testing-library/react-native`, mocking `../services/auth` and `../services/registration` (or `getSupabase`) as the existing req-5 and req-26 tests do. No real Supabase.
- AC-1 to AC-3: render `RegistrationForm`, get fields by accessibility label (`E-mail`, `Password`, `Repeat password`), assert `props.autoComplete` and `props.textContentType`.
- AC-4: render `LoginForm`, assert `autoComplete` is `email` and `current-password` and `textContentType` is `username` and `password`.
- AC-5, AC-6: `fireEvent.changeText` on the fields, assert the values are shown and the sign-in / register mock was not called; then press the button and assert it is called once.
- AC-7: mock AsyncStorage / SecureStore (or spy on `@react-native-async-storage/async-storage` `setItem`) and assert the form components never write to it; render the log-in screen after sign-out through the session guard (as in req-26 logout test) and assert empty fields.
- AC-8: no new test; the existing req-5 and req-26 acceptance tests must pass unchanged.
- Manual checks on iOS and Android phones as listed in the requirement.

## 9. Rollout and rollback
Ships as one small app PR with no backend step and no human install step. Rollback: revert the PR. No data is changed or created by this requirement, so nothing needs to be cleaned up. Credentials already saved in a phone's password manager stay there (the OS owns them).

## 10. Open questions
None
