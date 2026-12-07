# Test plan REQ-69
## Public surface the Developer must provide
- `testID="team-row-<team id>"` on the **outer row element** of every team, on both My Teams (`TeamListItem`) and Manage Teams (`ManageTeamsScreen`). This element carries the frame (border) and the vertical padding styles, and contains all of the row's texts and buttons. Tests read its flattened `style`.
- Frame: either no border (`borderWidth` 0/unset) or a light hex border colour (luminance >= 0.6, never `theme.blue`).
- Padding: effective top and bottom padding (`paddingTop`/`paddingBottom`, else `paddingVertical`, else `padding`) must be < 14.
- Every element with role `button` inside a row (My Teams header, Manage Teams add-members button and edit area) must have `minHeight` or `height` >= 44 in its own style. Note: the Manage Teams edit area has no `minHeight` today and needs one once the row padding shrinks.
- Existing texts, labels (`Add members: ...`, `Edit schedule: ...`, `Active: ...`), testIDs (`teams-empty`, `teams-error`) and routes stay unchanged.
## Mapping
| AC | Test file | Test name | Type |
|----|-----------|-----------|------|
| AC-1 | req-69/teamRowLook.test.tsx | AC-1: on My Teams no team row has a frame in the strong blue colour | screen |
| AC-2 | req-69/teamRowLook.test.tsx | AC-2: on Manage Teams no team row has a frame in the strong blue colour | screen |
| AC-3 | req-69/teamRowLook.test.tsx | AC-3: on My Teams each row has top and bottom padding smaller than 14 points | screen |
| AC-4 | req-69/teamRowLook.test.tsx | AC-4: on Manage Teams each row has top and bottom padding smaller than 14 points | screen |
| AC-5 | req-69/teamRowLook.test.tsx | AC-5: a My Teams row still shows ... / inactive marker / pressing a row expands and collapses | screen |
| AC-6 | req-69/teamRowLook.test.tsx | AC-6: a Manage Teams row still shows ... / add-members, edit area, switch / edit and reactivate | screen |
| AC-7 | req-69/teamRowLook.test.tsx | AC-7: every button in a My Teams row / Manage Teams row is at least 44 points high | screen |
| AC-8 | req-69/teamRowLook.test.tsx | AC-8: empty message / load error with working "Try again" | screen |
## Older tests changed
None.
## Not automatable (manual checks)
- AC-1..4 (look): tests only measure border and padding values. A human checks on iOS and Android that rows look light and compact, and can still be told apart (thin light separator or spacing).
- AC-7: the Switch has a native size; only pressables are measured.
- AC-8 loading state: not tested separately (the loading indicator is unchanged and is gone before any row can be found); a human checks that it still shows.
- Larger phone text size: text is not cut off and rows stay tidy.
## Mocks and fixtures
- `app/__tests__/helpers/teamsMock.ts` (existing fake backend) and the new `app/__tests__/helpers/rowStyle.ts` (style readers: border, padding, guaranteed height).
- Two teams with different place, season/year, weekday and times; one inactive.
- The AC-8 empty test passes before the change (it guards existing behaviour); the other 13 tests fail until the `team-row-<id>` testID exists.
