# Screen structure (as the code draws it today)

Canvas: iPhone 390 x 844. Safe area top 47, bottom 34. Tab bar 49 + 34. All units px = pt = dp. Use Flex layout everywhere; "fill" = stretch to parent width. Token names are the Penpot paths from tokens/penpot-tokens.json.

Shared components (build once on page "Components"):
- **Button/Primary**: fill color.brand.primary, radius.md, min height size.touch-min, text white font.size.md weight.semibold, padding horizontal space.lg. Variants: Disabled (fill primary-muted, 60% opacity), Pill (radius.pill, My Teams only), Legacy (fill legacy-blue, offer buttons).
- **Input**: border-width 1, color.border.input, radius.md, padding space.md, min height size.touch-min, text font.size.md.
- **TabBar**: flex row, 4 items, white, 1 px top border color.border.divider, item = icon 26 + label 10; selected = color.tab.active + semibold, others color.tab.inactive.
- **TeamRow**: flex column, centred, padding 4/2, 1 px bottom border color.border.divider, min height size.row-min, two lines separated by a 🏐 (font.size.xs, margin 8). Variants: Owner (bold), Inactive (color.text.muted, italic).
- **OfferCard**: border 1 color.border.card, radius.md, padding space.md, gap space.xs.
- **PlayBlock**: min 24 x 24, radius.sm, fill color.place.n, text 2 letters white font.size.2xs bold.

## 1. Login (no tab bar)
```
Screen (flex column, padding top 47 + space.xl, sides space.xl, gap space.sm)
├─ Title "Log in"            text.default, font 24/semibold, left, margin-bottom space.sm
├─ Input "E-mail"            border color.brand.legacy-blue
├─ Row (gap space.sm, align center)
│   ├─ Input "Password"      fill, border color.brand.legacy-blue
│   └─ Toggle "Show"         min 64 x 48, color.brand.primary, semibold
├─ Message (error, only when set)  font.size.sm, color.text.error
├─ Button/Primary "Log in"   margin-top space.sm        (state: "Logging in..." disabled)
└─ Row "No account yet?" + link "Register" (legacy-blue, semibold)
```
States to draw: default, error message, submitting.

## 2. My Teams (tab 1)
```
Screen (padding top 47; content padding space.xl, gap space.md)
├─ Title "My Teams"          centred, color.text.row, 24/semibold
├─ Row (gap space.md): Button/Pill "Add Team" (fill) + Button/Pill "Manage Teams" (fill)
├─ Row (space-between, min 48): label "Show inactive teams" + iOS switch
├─ [loading] spinner color.brand.primary
├─ [error]  text.error + Button/Primary "Try again"
├─ [empty]  text "The list is empty."
└─ TeamRow list (no gap): "S/26 🏐 Drazdiak/2" / "Mon 🏐 18:00 - 20:00 🏐 8 players"
TabBar: tab 1 selected
```
States: default, empty, loading, error, inactive shown, row expanded (players list, not drawn yet).

## 3. Play calendar, month view (tab 2)
```
Screen (white under the status bar; below it a scroll area fill color.surface.calendar-area)
  padding top space.calendar-top (72), sides space.sm, bottom space.2xl, gap space.md
├─ Title "Play calendar"     left, 24/semibold
├─ Row (gap space.sm): Tab "Month" (selected: fill primary, white, weight heavy) + Tab "Day" (outlined primary)
├─ Row (space-between, center): NavButton "‹" 48x48 primary radius.md + "June 2026" 20/semibold + NavButton "›"
├─ [loading / error / empty states as on My Teams]
├─ Calendar card (radius.lg, border 1 color.border.calendar, clip)
│   ├─ Header row: 7 equal columns, fill color.brand.legacy-blue, white 12/semibold, padding 8
│   └─ 5-6 week rows: 7 equal columns (flex 1, min-width 0), each cell height 88,
│        right+bottom hairline border color.border.calendar, number top-left 12px,
│        PlayBlocks centred (wrap, gap 2). Variants: Empty (calendar-empty-cell), Today (calendar-today, number bold underlined), Selected (3 px legacy-blue border)
└─ Day section card (below the fold): place 18/semibold, "Court n", "18:00 - 20:00", "Call for replacement" button
TabBar: tab 2 selected
```
The screen scrolls vertically. Swipe left/right changes month.

## 4. My replacements (tab 3)
```
Screen (padding top 47; content padding space.xl, gap space.md)
├─ Title "My replacements"    left, 24/semibold
└─ OfferCard list:
    "Team S/26" 18/semibold; place/court; date; time; charge or "No charge";
    player rows (name + tag "Owner" + badge "Needs replacement");
    "2 of 3 places taken" semibold;
    Button/Legacy "Apply"  or  "You have a place" + Button/Legacy "Take back my application"
TabBar: tab 3 selected
```
States: loading, empty ("No replacement offers for you right now."), error, offer full (no button).

## 5. My profile (tab 4)
```
Screen (padding top 47, vertical 20)
├─ Title "My profile"         centred
├─ Form (padding space.xl, gap space.sm)
│   ├─ Label "Display name" (16/semibold, margin-top 8) + Input (border color.border.input-profile)
│   ├─ Label "Language" + radio row (gap space.sm): Choice "English" (selected: fill primary, 2 px border, bold) + Choice "Slovenčina"
│   ├─ Label "New password" + Input (secure)
│   ├─ Label "Repeat new password" + Input (secure)
│   ├─ [error / message text]
│   └─ Button/Primary "Save"  min width 120 (disabled until a change)
└─ Button/Primary "Log out"  centred, padding horizontal space.2xl, margin vertical space.2xl
TabBar: tab 4 selected
```
