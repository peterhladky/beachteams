# Tokens and where they come from

Penpot token path -> value -> source in the code.

## Colours
| Token | Value | Source / use |
|---|---|---|
| color.brand.primary | #3A4F8F | theme.primary: buttons, selected tab, tab text, links, switch row buttons |
| color.brand.accent | #F26B5B | theme.accent: defined, barely used on screens |
| color.brand.primary-muted | #8C93A8 | theme.primaryMuted: disabled Save |
| color.brand.legacy-blue | #0033A0 | theme.blue: calendar header, selected day, offer buttons, login input border, Register link, place colour 1 |
| color.brand.legacy-yellow | #FFD100 | theme.yellow: not used on any screen today (requirements ask for blue and yellow) |
| color.text.default | #111827 | theme.text |
| color.text.row | #1B2238 | theme.rowText: My Teams titles and rows |
| color.text.muted | #8C93A8 | theme.rowTextInactive |
| color.text.error | #B00020 | theme.error, but hard-coded in 16 component files |
| color.surface.calendar-area | #EAF0FB | hard-coded in PlayCalendarScreen |
| color.surface.calendar-empty-cell | #F5F7FC | hard-coded |
| color.surface.calendar-today | #FFF6CC | hard-coded |
| color.surface.mark / color.text.mark | #FDE7E1 / #8A1C00 | hard-coded in ReplacementOfferCard |
| color.border.divider | #E6E9F2 | theme.divider, theme.tabBarBorder |
| color.border.calendar | #B8C4E6 | theme.inactiveTab |
| color.border.card | #C9CED6 | hard-coded in ReplacementOfferCard |
| color.place.1-8 | #0033A0 #B3261E #1B7F3B #7B3FA0 #9A4A00 #0E7490 #9D174D #4B5563 | PLACE_PALETTE in lib/placeCode.ts |

## Inconsistencies visible in the code (design decisions for you)
1. **Two blues.** #3A4F8F (new "variant C") is on the tab bar, My Teams, buttons, calendar tabs and profile; #0033A0 (old look) is still on the calendar header, selected day, offer buttons, login field borders and the Register link. REQ-120 only restyled the tab bar and My Teams; #121 to #126 were meant to follow.
2. **Yellow is gone.** The requirements say "main colors blue and yellow"; yellow appears only as the pale "today" cell.
3. **Hard-coded colours.** Seven colours live outside theme.ts although REQ-120 says components must use named tokens.
4. **Titles:** centred on My Teams, My profile and the team forms; left-aligned on Log in, Play calendar and My replacements.
5. **Corner radius:** 24 (pill) buttons only on My Teams; 8 on every other button.
6. **Input borders:** primary on team forms, legacy blue on login, light grey on profile.
7. **Calendar top padding 72** is a workaround so the calendar clears the Expo Go settings button; it will look wrong in a real build.
8. **Fonts:** system font (SF Pro on iPhone, Roboto on Android). Penpot has neither, so the tokens use Inter as a stand-in; metrics differ slightly.

## Import notes
- Import replaces the global token set, so import before you add your own.
- Penpot's docs show only `"$type": "color"` explicitly. The other type names (`spacing`, `sizing`, `borderRadius`, `borderWidth`, `fontSizes`, `fontWeights`, `fontFamilies`) are my best match to Penpot's types. If an import is rejected or a type is missing, create one token of that type in Penpot, export, and compare the `$type` strings; then tell Claude and the file will be fixed.
