# Test plan REQ-6

## Public surface the Developer must provide
- Routes in `app/src/app/` (the tests render the real tree with `renderRouter('./src/app')`, start URL `/`):
  `(tabs)/_layout.tsx` (Expo Router `Tabs`), `(tabs)/index.tsx` (Play calendar, home), `(tabs)/my-teams.tsx`, `(tabs)/my-replacements.tsx`, `(tabs)/my-profile.tsx`, root `_layout.tsx` hosting `(tabs)`.
- Tab order: My Teams, Play calendar, My replacements, My profile. The first screen shown must be Play calendar (selected), although My Teams is the first tab.
- Each tab item: `accessibilityLabel` exactly equal to its name (no ", tab, 1 of 4" suffix), `role="tab"` (Expo Router's default item has role `button`, so a custom `tabBarButton` that passes the props through with `role="tab"` is needed) and `accessibilityState.selected` true only on the active tab. Each item contains a text label with the name.
- Colours: tab bar background `#0033A0` (style on the bar container); selected label colour `#FFD100`; inactive label colour different and set.
- Screens: header must be hidden (`headerShown: false`), so the title is the only text apart from tab labels. Title text equals the name exactly, rendered once outside the tab bar, dark colour (luminance < 0.3), inside a container with white background (`#fff`/`#ffffff`/`rgb(255, 255, 255)`) and `alignItems` + `justifyContent` `center`.
- Safe area: tab bar style has bottom/left/right padding (or margin) >= the insets (React Navigation does this with a `SafeAreaProvider`). Screen content must sit in a `SafeAreaView` (`react-native-safe-area-context`) with edges top/left/right, or have padding >= the insets, between the title and the screen. Do not hard-code inset values.
- Icons: any icon-font glyphs are rendered as text and ignored by the tests (single non-alphanumeric characters).
- `@expo/vector-icons` must be installed by a human first (it is missing from `app/package.json`/`node_modules` today).
- The old `app/__tests__/home.test.tsx` checks the removed Welcome screen; the Developer must update/remove it (not an acceptance test).

## Mapping
| AC | Test file | Test name | Type |
|---|---|---|---|
| AC-1 | req-6/tabs.test.tsx | AC-1: the Play calendar screen is displayed at start... | screen |
| AC-2 | req-6/tabs.test.tsx | AC-2: the tab bar shows exactly four items in the order... | screen |
| AC-2 | req-6/tabs.test.tsx | AC-2: each tab item has its text label... | screen |
| AC-3 | req-6/tabs.test.tsx | AC-3: tapping "My Teams", "My replacements" or "My profile"... | screen |
| AC-3 | req-6/tabs.test.tsx | AC-3: tapping "Play calendar" returns... | screen |
| AC-4 | req-6/tabs.test.tsx | AC-4: the selected tab is yellow #FFD100... | screen |
| AC-4 | req-6/tabs.test.tsx | AC-4: the tab bar background is blue #0033A0 | screen |
| AC-5 | req-6/tabs.test.tsx | AC-5: the screen background is white and the name text is dark | screen |
| AC-5 | req-6/tabs.test.tsx | AC-5: no text other than the screen name and the tab labels... | screen |
| AC-6 | req-6/tabs.test.tsx | AC-6: ...the tab bar is laid out inside those insets | screen |
| AC-6 | req-6/tabs.test.tsx | AC-6: ...screen content is laid out inside the top, left and right insets | screen |
| AC-7 | req-6/tabs.test.tsx | AC-7: at 360x640 portrait... / at 640x360 landscape... | screen (presence only) |
| AC-8 | req-6/tabs.test.tsx | AC-8: ...label equal to its name and the role "tab" / only the selected tab... | screen |

## Not automatable (manual checks)
- AC-2 (icon part): that each item shows a meaningful icon above its label. Tests only check labels; a human looks at the tab bar on a phone.
- AC-7 (real layout): jest does not measure layout, so "not cut off" is checked as presence only. A human rotates a real iPhone and Android phone (Expo Go) and checks nothing is clipped, also with a large system text size.
- AC-6 (real device): native insets are not applied in jest; a human checks notch, status bar, Expo Go menu and system navigation bar in portrait and landscape.
- Look and feel, contrast and font scaling (manual checks in the requirement).

## Mocks and fixtures
- `react-native-safe-area-context`: only `SafeAreaProvider` is wrapped to inject `initialMetrics` (frame + insets) because Expo Router mounts its own provider.
- `Dimensions.get` is spied to the tested window size. No network, no Supabase, no timers. `@expo/vector-icons` is deliberately not mocked.
- Expected state now: all 15 tests fail (no tab bar exists: "Unable to find an element with role: tab").
