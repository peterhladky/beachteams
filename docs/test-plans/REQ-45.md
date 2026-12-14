# Test plan REQ-45

## Public surface the Developer must provide
- `app/src/services/profile.ts`: `getMyLanguage(userId: string)` returning `{ ok: true, language } | { ok: false }`. It selects only `language` from `profile_private` with `.eq('id', userId).single()`; an error, a missing row or a thrown error gives `{ ok: false }` (never throws).
- `app/src/lib/registrationValidation.ts`: `validateUsername(name, language = 'en')` and `passwordProblem(password, language = 'en')` (language is the optional **second** argument, `'en' | 'sk'`). Default output stays English.
- The language mechanism is exercised through the real route tree (`app/src/app`), so the provider must be mounted in `_layout.tsx` (design: `LanguageProvider` inside `SessionProvider`). Module names inside `src/i18n` and `useLanguage` are free: the tests do not import them.
- The provider must tolerate `getMyLanguage` throwing, rejecting, returning `{ ok: false }`, or returning a value other than `en` / `sk` (all give English, AC-8). Older route tests (REQ-6, REQ-106 route) mock `services/profile` or `lib/supabase` without `getMyLanguage`/`from`; there the call fails and the app must stay English and usable.
- Language is read for the session user id (`getMyLanguage(session.user.id)`) at login and at app start. With no session `getMyLanguage` is not called.
- Existing testIDs/roles stay: `profile-message`, `profile-error-name`, `profile-error-password`, `profile-load-error`, `profile-loading` (its `accessibilityLabel` is the translated "Loading..."), radios with role `radio`, tabs with role `tab` whose `accessibilityLabel` is the translated title, log-out `Alert.alert(title, undefined, [cancel, destructive log-out])`.
- Slovak wording: exactly Table 1 of the requirement. Language choice labels are `English` and `Slovenčina` in both languages.
- After a successful language save the screen calls the language change without reloading the profile (`getMyProfile` is called once).

## Mapping
| AC | Test file | Test name | Type |
|---|---|---|---|
| AC-1 | languageRoute.test.tsx | AC-1: ... tab titles; title, fields, buttons; log-out confirmation; loading label; load error; name error / taken / saved; saving text; failure messages; each password message; language-failed message; read at login | screen (route) |
| AC-1 | languageLogic.test.ts | AC-1: getMyLanguage reads only the language...; validateUsername / passwordProblem Slovak | unit |
| AC-2 | languageRoute.test.tsx | AC-2: tabs and My profile texts; log-out confirmation; profile messages (English) | screen (route) |
| AC-2 | languageLogic.test.ts | AC-2: getMyLanguage returns English as saved | unit |
| AC-3 | languageRoute.test.tsx | AC-3: log-in screen is English and no language is read; registration screen is English | screen (route) |
| AC-3 | languageLogic.test.ts | AC-3: without a language the messages stay English | unit |
| AC-4 | languageRoute.test.tsx | AC-4: English to Slovak; Slovak to English; no switch without Save | screen (route) |
| AC-5 | languageRoute.test.tsx | AC-5: both choices and selected state in English and Slovak | screen (route) |
| AC-6 | languageRoute.test.tsx | AC-6: stays English with message; Slovak stays Slovak | screen (route) |
| AC-7 | languageRoute.test.tsx | AC-7: Slovak member logs out, English log-in screen, next member gets English | screen (route) |
| AC-8 | languageRoute.test.tsx / languageLogic.test.ts | AC-8: error, rejection, missing value, unknown value give English and a usable app; service never throws | screen + unit |

Some tests (AC-2, AC-3, parts of AC-8, English defaults) pass before the feature exists: they protect "unchanged English" behaviour. The rest fail until the feature exists.

## Older tests changed
- `app/__tests__/acceptance/req-106/profileSettings.test.tsx`, REQ-106 AC-1 (replaced, approved in the requirement): the `slovak()` helper asserted the radio name `'Slovak'`; now `'Slovenčina'`. One line.
- `app/__tests__/acceptance/req-106/profileRoute.test.tsx`, REQ-106 AC-1 (replaced): the not-selected radio was looked up as `'Slovak'`; now `'Slovenčina'`. One line.
- Until the feature exists these two files fail (they already expect the new label). Test titles that say "Slovak" were left as they are.

## Not automatable (manual checks)
- AC-1 on a second phone: log in with an account saved as Slovak and check the tabs and My profile. Check by logging in on a real device.
- Long Slovak texts on small screens, also with a large system font size: look at My profile and the tab bar on a small phone.
- Slovak texts of the log-out dialog on the real OS dialog (the test checks the arguments given to `Alert.alert`).
- Not tested on purpose: the accessibility labels found only inside components other than those listed above (the developer lists them in the PR); dictionary key names (not part of the contract).

## Mocks and fixtures
- `lib/supabase` mocked with `createAuthMock()` (`__tests__/helpers/authMock.ts`); `services/profile` mocked with `createProfileMock()` plus the new `createLanguageMock()` (`__tests__/helpers/languageMock.ts`, `getMyLanguage`).
- `saveMemberLanguage('en' | 'sk')` in the route test sets both the language read and the profile loaded by My profile.
- `Alert.alert` is spied on; AC-7 calls the destructive button's `onPress` to log out.
- The service test mocks `getSupabase().from(...).select(...).eq(...).single()`.
