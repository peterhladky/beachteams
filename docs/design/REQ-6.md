# Design: REQ-6 Blue/yellow bottom tab navigation with placeholder screens

Status: draft   Risk: high   Requirement: #6

## 1. Context and goal
Give the app a blue/yellow look and a bottom tab bar with four placeholder screens (My Teams, Play calendar = home, My replacements, My profile). Covers AC-1 to AC-8. No data, no backend.

## 2. Options considered
| Option | Pros | Cons |
|---|---|---|
| A (chosen) | Expo Router `Tabs` layout in a `(tabs)` route group; uses the installed `expo-router` (SDK 58) and its `react-native-screens` / `safe-area-context`. Built-in selected state, a11y role and safe-area handling. Only new package: `@expo/vector-icons`. | Needs the human to add one package. |
| B | Custom tab bar built from `Pressable`s | No dependency on tab internals | Re-implements a11y, safe area, landscape; more code and more bugs. Rejected. |

## 3. Decision
Option A. One tabs layout configures colours, icons and labels for all four tabs; each screen is a tiny shared placeholder component. Colours live in one small theme file. The current `index.tsx` Welcome content is replaced.

## 4. App changes
- Screens / routes / navigation (all route files stay thin):
  - `app/src/app/_layout.tsx`: root `Stack` with `<Stack.Screen name="(tabs)" options={{ headerShown: false }} />`; keep `StatusBar`.
  - `app/src/app/(tabs)/_layout.tsx` (new): `Tabs` with `Tabs.Screen` order: `my-teams`, `index` (Play calendar), `my-replacements`, `my-profile`.
  - `app/src/app/(tabs)/index.tsx`: Play calendar (home, URL `/`). Replaces current Welcome screen (AC-1). No `initialRouteName` needed because `index` is the default route; in the layout, keep it second via `Tabs.Screen` order. Developer must verify in a test that the first rendered screen is Play calendar even though My Teams is the first tab (if Expo Router would open the first tab, set `initialRouteName="index"` in `unstable_settings` / the layout, as per the SDK 58 docs).
  - `app/src/app/(tabs)/my-teams.tsx`, `my-replacements.tsx`, `my-profile.tsx`: each renders `<PlaceholderScreen title="..." />`.
- Components, hooks, services:
  - `app/src/components/PlaceholderScreen.tsx`: white background, centred dark-text title (`accessibilityRole="header"`), `allowFontScaling` default (follows system text size), wrapped in `SafeAreaView` from `react-native-safe-area-context` with edges top/left/right (bottom/left/right are handled by the tab bar, see below). No other text.
  - `app/src/constants/theme.ts`: `blue '#0033A0'`, `yellow '#FFD100'`, `white '#FFFFFF'`, `text '#111827'`, `inactiveTab` a light blue-grey with enough contrast on blue (e.g. `#B8C4E6`; developer checks contrast ≥ 4.5:1 against `#0033A0`).
  - Tab options in `(tabs)/_layout.tsx`: `tabBarStyle.backgroundColor = blue`, `tabBarActiveTintColor = yellow`, `tabBarInactiveTintColor = inactiveTab`, `tabBarShowLabel: true`, `tabBarLabel` = name, `tabBarAccessibilityLabel` = name, `tabBarIcon: ({ color, size }) => <Ionicons name=... color={color} size={size} />`. Suggested Ionicons: `people`, `calendar`, `swap-horizontal`, `person`. Labels use the default (system font, scale with text size); keep `tabBarAllowFontScaling` default and let the bar grow in height rather than clip.
- Safe area (AC-6, AC-7): the React Navigation bottom tab bar already pads for the bottom inset and, in landscape, the left/right insets, provided a `SafeAreaProvider` is present (Expo Router adds one). Screens add top/left/right padding via `SafeAreaView`. Do not hard-code inset numbers. Tests mock `SafeAreaProvider` `initialMetrics` with non-zero insets.
- Orientation: `app/app.json` currently has `"orientation": "portrait"`, which makes AC-7 (landscape) untestable on a real device. Change it to `"default"` (one-line config change, no permission). Tab bar and placeholders use flex layout only, no fixed widths, so 360x640 and 640x360 both fit.
- State handling: screens are static; no loading/empty/error/offline states apply (stated in the requirement). No network call is made.
- Existing test `app/__tests__/home.test.tsx` checks the old Welcome text and will fail once the home screen is replaced; the Developer updates or removes it (it is not an acceptance test).
- Existing `docs/design/REQ-1.md` plans a link on the home screen; the owner said to ignore that conflict. REQ-1 will need a rebase onto the Play calendar screen later.

## 5. Data and backend (Supabase)
- Tables / columns: none.
- Row Level Security policies: none (no tables).
- Storage buckets, auth impact: none.
- Migration plan: none.

## 6. Dependencies and permissions
- New packages: `@expo/vector-icons` (Expo-maintained, bundled with Expo Go, glyph fonts loaded by `expo-font`, which is already a transitive dependency of `expo`; the human installs the SDK-compatible version with `npx expo install`). Not found in `app/package.json` today, so a human must add it before development starts (HARD-RULES 12).
- No other new packages (no `@react-navigation/*` direct dependency; `Tabs` comes from `expo-router`). If the Developer finds `expo-font` is not resolvable, stop and ask rather than adding it.
- New app permissions: none.

## 7. Threats and mitigations
No data, no network, no auth: broken access control, data exposure and injection do not apply. Relevant points:
- Supply chain: one new package, Expo-maintained and SDK-pinned by `npx expo install`; the human reviews the `package.json`/lockfile diff.
- Accessibility regressions (low contrast, clipped labels): covered by AC-4, AC-7, AC-8 and the manual checks.

## 8. Test strategy hints (for the Test Designer)
- Screen tests with `@testing-library/react-native` rendering the router via `expo-router/testing-library` (`renderRouter`) with a mocked or real `(tabs)` tree; wrap with `SafeAreaProvider` `initialMetrics` for AC-6/AC-7.
- AC-1: initial route renders "Play calendar".
- AC-2: tab bar has exactly four tab items in order; each has a label and an icon (query by role `tab` and label; icons may be mocked to a simple element).
- AC-3: `fireEvent.press` on each tab shows its name; pressing Play calendar returns.
- AC-4: assert tab bar `backgroundColor` `#0033A0`, selected tint `#FFD100`, inactive tint different (flattened style on the tab label/icon).
- AC-5: screen background white, text colour dark, only title plus four labels as text.
- AC-6: with non-zero insets, assert padding on screen container and tab bar.
- AC-7: mock `Dimensions` / `useWindowDimensions` for 360x640 and 640x360; assert all four items and title render (layout is not truly measured in jest; keep to presence checks).
- AC-8: each tab has `accessibilityLabel` equal to its name, role `tab`, and `accessibilityState.selected` true only on the active one.
- Mock `@expo/vector-icons` only if it fails in jest-expo; no Supabase mocking needed.

## 9. Rollout and rollback
Ships as one PR after the human adds `@expo/vector-icons`. No data and no migrations, so rollback is a plain revert of the PR (including the `app.json` orientation change and the `package.json` dependency if desired). Nothing is stored on devices.

## 10. Open questions
None
