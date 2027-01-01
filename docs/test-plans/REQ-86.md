# Test plan REQ-86

## Public surface the Developer must provide
- `app/src/services/pushTokens.ts` exporting `registerThisPhone(): Promise<void>` and `removeThisPhone(): Promise<void>`; both never throw.
- `registerThisPhone`: `Notifications.getPermissionsAsync()`; only when `status === 'undetermined'` call `requestPermissionsAsync()`; if not granted return silently; else `Notifications.getExpoPushTokenAsync({ projectId })` with `projectId` from `expo-constants` (`Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId`); then `getSupabase().rpc('register_push_token', { p_token })` with exactly that one argument (no user id). No `from(...)` insert/upsert/update.
- `removeThisPhone`: gets the token the same way, then `getSupabase().from('push_tokens').delete().eq('token', <token>)` (further `.eq` calls allowed). Errors swallowed.
- Imports: `import * as Notifications from 'expo-notifications'` (or named imports) and `import Constants from 'expo-constants'`. Supabase is read through `getSupabase()` from `app/src/lib/supabase`.
- `app/src/hooks/usePushRegistration.ts` (name free, design suggests it) mounted in `app/src/app/(tabs)/_layout.tsx`: calls `registerThisPhone()` once per logged-in user id per app run, never when logged out. Rejections must be swallowed.
- `LogoutButton`: on confirm, `await removeThisPhone()` (bounded by a timeout of about 3 s, errors swallowed), then `signOut()`.
- `expo-notifications` is not installed yet (a human installs it, design section 6). The tests mock it as a virtual module, so they run before and after installation.

## Mapping
| AC | Test file | Test name | Type |
|---|---|---|---|
| AC-1 | pushTokens.test.ts | AC-1: when the phone has not been asked yet... once | unit |
| AC-1 | pushTokens.test.ts | AC-1: the system is not asked again when permission is already granted | unit |
| AC-1 | flow.test.tsx | AC-1: a logged-in member reaching the main screens triggers the registration once | screen |
| AC-1 | flow.test.tsx | AC-1: nothing is registered while nobody is logged in | screen |
| AC-1 | flow.test.tsx | AC-1: logging in triggers the registration for the new session | screen |
| AC-2 | pushTokens.test.ts | AC-2: after the member allows... / already has permission | unit |
| AC-3 | pushTokens.test.ts | AC-3: opening the app again saves no second copy | unit |
| AC-4 | pushTokens.test.ts | AC-4: refuses / failing permission request | unit |
| AC-4 | flow.test.tsx | AC-4: a registration that fails does not show any error | screen |
| AC-5 | pushTokens.test.ts | AC-5: after a refusal the permission request is not shown again | unit |
| AC-6 | pushTokens.test.ts | AC-6: removing this phone deletes this phone's token row | unit |
| AC-6 | flow.test.tsx | AC-6: confirming "Log out" removes the token first, then logs out | screen |
| AC-7 | pushTokens.test.ts | AC-7: a failing removal never throws | unit |
| AC-7 | flow.test.tsx | AC-7: removal fails / never finishes, still logged out | screen |
| AC-8 | pushTokens.test.ts | AC-8: saved only through the function using the logged-in member | unit |
| AC-9 | pushTokens.test.ts | AC-9: no push token -> nothing saved, no failure; failed save does not throw | unit |

## Older tests changed
None. Note for the Developer/repair mode: once the tabs layout calls the registration, older router tests (for example `req-26/logout.test.tsx`) run it with only an `auth` Supabase mock and without `expo-notifications` mocked. `registerThisPhone` must therefore never throw, including when the `expo-notifications` module or `supabase.rpc` is unavailable (load them lazily inside try/catch). If an older test still breaks, that is left to the test repair.

## Not automatable (manual checks)
- The real system permission prompt appearing once on real iOS and Android phones, and a token row being stored: a human logs in on a real phone with a development build, accepts the prompt and checks the `push_tokens` table.
- Token removed after log-out on a real phone: check the table after logging out.
- RLS/function behaviour (own rows only, owner moves on a shared phone, AC-3 primary key, AC-8 in the database): SQL is not testable in jest; reviewed by reading the migration and checked manually.

## Mocks and fixtures
- `expo-notifications`: virtual mock (`getPermissionsAsync`, `requestPermissionsAsync`, `getExpoPushTokenAsync`, `setNotificationChannelAsync`, `AndroidImportance`).
- `expo-constants`: project id `test-project-id`.
- Supabase: `rpc`, `from(...).delete().eq(...)`, `insert`/`upsert`/`update` spies; router tests use `createAuthMock` and mock `services/pushTokens`.
- Token: `ExponentPushToken[abcdefghijklmnop]`.
