# Design: REQ-45 Show tabs and My profile in English or Slovak per saved language

Status: draft   Risk: medium   Requirement: #45

## 1. Context and goal
After login the tabs, My profile and the log-out button follow the member's saved language (`profile_private.language`, `en`/`sk`, stored by REQ-106). Before login everything is English. This note also defines the small language mechanism that follow-ups B (#110) and C (#111) reuse. Covers AC-1 to AC-8.

## 2. Options considered
| Option | Pros | Cons |
|---|---|---|
| A (chosen): own tiny React context + plain TypeScript text dictionaries | No new package, no native code, risk stays medium, easy to test (wrap in provider) | We write a small `t`-style lookup ourselves (no plural/format library; not needed) |
| B: `i18next` + `react-i18next` + `expo-localization` | Standard | New dependencies (`expo-localization` is native code, so risk becomes high); phone language is explicitly out of scope; overkill for 2 languages |

## 3. Decision
Option A. A `LanguageProvider` sits inside `SessionProvider`. It holds the active language (`'en' | 'sk'`):
- no session: always `'en'` (AC-3, AC-7: derived from the session, so nothing from an earlier member survives logout);
- session present: read the member's own `profile_private.language` once per user id; on any error or unknown value use `'en'` (AC-8);
- after a successful language save on My profile the screen calls `setLanguage(code)` and everything re-renders in the new language without restart (AC-4). On failed save nothing is called, so the language stays (AC-6).
Texts live in typed dictionaries; components read them with a `useTexts()` hook. Language choice labels are the same constants in both languages (AC-5).

## 4. App changes
- Screens / routes / navigation: no new routes. `app/src/app/_layout.tsx` wraps `RootStack` in `LanguageProvider`; while a session exists and the language is still being read, `RootStack` keeps showing the existing loading indicator (avoids an English flash before Slovak). The loading label there stays English (the language is not known yet). `app/src/app/(tabs)/_layout.tsx` gets tab titles from `useTexts()` (title, `tabBarLabel`, and the `createTabButton(...)` accessibility label).
- New files:
  - `app/src/i18n/types.ts`: `Language = 'en' | 'sk'` (re-use `ProfileLanguage` from `services/profile.ts`).
  - `app/src/i18n/texts.ts`: `const en = {...}` and `const sk: typeof en = {...}` (the `typeof en` makes the compiler reject a missing Slovak key). Groups: `tabs`, `auth` (logout button, logout title, cancel, loading), `profile` (all of today's `profileTexts` plus profile validation messages, and the accessibility labels found in components). `languageNames` (`English`, `Slovenčina`) is shared and identical in both. Slovak wording is exactly Table 1 of the requirement; extra short labels are listed by the developer in the PR description. B and C add their own groups here.
  - `app/src/hooks/useLanguage.tsx`: `LanguageProvider`, `useLanguage()` returning `{ language, loading, setLanguage }`, and `useTexts()` returning `texts[language]`. Context default value is `{ language: 'en', loading: false, setLanguage: noop }` so existing tests and screens rendered without the provider keep working in English.
- Changed files:
  - `services/profile.ts`: add `getMyLanguage(userId)` selecting only `language` from `profile_private` (own row, existing select policy); returns `{ ok: true, language } | { ok: false }`. Same module, same `client()` pattern; no queries in components.
  - `constants/profileTexts.ts` / `constants/authTexts.ts`: the logout/cancel and profile entries move to the dictionary. English strings stay byte-identical (AC-2). `authTexts` keeps the log-in/registration texts (screens stay English). Remove `profileTexts.slovak = 'Slovak'`; the label becomes `Slovenčina` (replaced REQ-106 AC-1).
  - `components/ProfileSettings.tsx`, `components/LogoutButton.tsx`: use `useTexts()`; selected radio state and roles unchanged. The loading indicator accessibility label `"Loading"` becomes a translated key (`Načítava sa...` in Slovak).
  - `hooks/useProfileSettings.ts`: use `useTexts()` for messages; after `updateMyLanguage` succeeds call `setLanguage(language)`. Messages in a save that mixes success and failure are built after the language change, so they appear in the new language when the language save worked and in the old one when it failed.
  - `lib/registrationValidation.ts` (`validateUsername`, `passwordProblem`) and `lib/profileValidation.ts`: the registration screen must stay English, so keep these functions' default output unchanged and add an optional `language` parameter (default `'en'`) that picks the message from the dictionary. `validateProfileEdit` receives the language and passes it on. Registration messages are not moved yet (out of scope).
- State handling: loading = existing profile loader plus the root loader while the language is read; error/offline = English fallback, no blocking message (AC-8); empty: not applicable. Race rule: if `setLanguage` is called while the initial read is still in flight, the later read result is ignored for that user.

## 5. Data and backend (Supabase)
- Tables / columns: none new. Reads existing `profile_private.language`.
- RLS: no change. The member reads only their own row through the existing REQ-106 policy (`id = auth.uid()`); the developer must not add any new read path or policy.
- Storage / auth impact: none. The language is held in memory only; nothing is stored on the phone (out of scope).
- Migration plan: none.

## 6. Dependencies and permissions
- New packages: none. (If the developer finds one is needed, stop and ask; the risk would become high.)
- New app permissions: none.

## 7. Threats and mitigations
- Information disclosure / spoofing: the read is scoped by RLS to the caller's own row; `userId` comes from the session. Language is not sensitive beyond that.
- Stale language of the previous member (AC-7): language is derived from the current session, reset to `'en'` when the session is null, and the per-user "explicit set" marker is keyed by user id.
- Tampering/injection: dictionary texts are static; member-typed text (names) is never run through the dictionary and no placeholder formatting is added in A.
- Denial of service: a hanging read would keep the root loader up. The Supabase client call fails on network error and then falls back to English; the developer must not add retries or polling.

## 8. Test strategy hints (for the Test Designer)
- Unit: dictionary parity (every key of `sk` present and non-empty; English values equal today's strings; `languageNames` equal in both); Table 1 rows match the Slovak values; `validateProfileEdit`/`passwordProblem` return Slovak with `'sk'` and unchanged English by default (registration tests stay valid).
- Screen tests (mock `services/profile` and `services/auth`; wrap in the real `LanguageProvider` with a mocked session): AC-1 (Slovak tabs, profile, logout button and confirmation via `Alert.alert` spy), AC-2, AC-4 (save succeeds, texts switch, and back), AC-5 (radios "English"/"Slovenčina" in both languages, selected state), AC-6 (`updateMyLanguage` fails, stays English, "The language could not be saved." shown), AC-7 (session changes from Slovak member to null to English member), AC-8 (`getMyLanguage` rejects/returns not ok/invalid value gives English and the app is usable), AC-3 (login and register screens English with no session even after a Slovak session).
- Existing REQ-106 acceptance tests that select the radio by the name "Slovak" must be updated by the Test Designer (approved in the requirement as a replaced criterion). Other acceptance tests keep passing because the default is English.
- Manual: second phone with Slovak account; long Slovak texts on small screens and large fonts.

## 9. Rollout and rollback
Ships as one PR; no migration, no package. Rollback is a plain revert: no data changed, the stored language values are untouched, and the app returns to English-only.

## 10. Open questions
None
