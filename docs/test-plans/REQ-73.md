# Test plan REQ-73

## Public surface the Developer must provide
- `getSupabase()` client used only through `rpc` for this feature (a test fake fails any `from(...)` call):
  - `rpc('my_plays', { p_year: number, p_month: number })` (month 1-12) -> rows `{ play_date 'YYYY-MM-DD', team_id, place, court, start_time 'HH:MM:SS', end_time 'HH:MM:SS' }`
  - `rpc('play_player_names', { p_team: string })` -> rows `{ name, is_owner, is_external }` (names only)
  - A call that throws or returns `{ error }` is the error state; it must never show server error text.
- Route `/` (tab "Play calendar") renders the calendar; the route file stays thin.
- `app/src/lib/calendarGrid.ts` exports
  - `buildMonthGrid(year: number, month: number /*1-12*/, today: Date): Array<Array<{ day: number; isToday: boolean } | null>>` - weeks of exactly 7 entries, Monday first, `null` for days of other months, `isToday` true only for the day of `today`.
  - `shiftMonth(year, month, delta): { year: number; month: number }`.
- Screen (all queried with `hidden: true`):
  - the screen keeps its heading text "Play calendar" exactly once outside the tab bar (REQ-6 tests for colours, insets and sizes still rely on it);
  - `testID="month-title"` whose text is exactly `<English month name> <year>`, e.g. `June 2026`;
  - buttons (role `button`) named exactly `Previous month`, `Next month`; month changes call `my_plays` with the new year/month (also across years);
  - weekday header texts exactly `Mon Tue Wed Thu Fri Sat Sun`, in that order in the tree;
  - one cell per day of the shown month with `testID="day-YYYY-MM-DD"` (no cells for days of other months); a day cell is not a button;
  - today's cell contains an element with an accessibility label containing "today" (not colour alone); no other cell does;
  - each play is a `button` inside its day cell; its accessible name contains place, court, start and end time in this order (e.g. `Play at Alpha court 3, 18:00 to 19:30`); its text shows place, court and times as `HH:MM` (seconds trimmed);
  - empty month (ready, zero rows): text matching `/no plays this month/i` while the calendar stays shown;
  - loading: element with accessibility label matching `/loading/i` (plays are not shown, the empty message is not shown);
  - error: `testID="plays-error"` (friendly text, no server details) and a button named `Try again` that calls `my_plays` again for the shown month; the month buttons stay usable;
  - pop-up on play press: calls `play_player_names` with `{ p_team }`, lists every name as its own text, shows a button named `Close` that removes the pop-up; if names fail, text matching `/could not load/i` and `Close` still works.
- Heading and test assumptions: "today" comes from `new Date()` (tests fake `Date` only).

## Mapping
| AC | Test file | Test name | Type |
|---|---|---|---|
| AC-1 | req-73/playCalendar.test.tsx | AC-1: a month calendar is shown for the current month | screen |
| AC-1 | req-73/playCalendar.test.tsx | AC-1: the current day is marked as today, not by colour alone | screen |
| AC-1 | req-73/playCalendar.test.tsx | AC-1: the weekday names are column headers starting with Monday | screen |
| AC-1 | req-73/calendarGrid.test.ts | AC-1: weeks / Sunday start / leap February / six weeks / only today marked | unit |
| AC-2 | req-73/playCalendar.test.tsx | AC-2: (4 tests) place, court, times on each matching weekday; two teams same day; accessible label; player-only team | screen |
| AC-3 | req-73/playCalendar.test.tsx | AC-3: no play before season start / after season end; first and last day included | screen (fake server applies the SQL rules) |
| AC-4 | req-73/playCalendar.test.tsx | AC-4: not a member / inactive team not shown | screen (fake server applies the SQL rules) |
| AC-5 | req-73/playCalendar.test.tsx | AC-5: next/previous month; Dec -> Jan; Jan -> Dec | screen |
| AC-5 | req-73/calendarGrid.test.ts | AC-5: shiftMonth | unit |
| AC-6 | req-73/playCalendar.test.tsx | AC-6: pop-up lists names and closes; load failure in pop-up; no contact tables read | screen |
| AC-7 | req-73/playCalendar.test.tsx | AC-7: empty month message with calendar; message follows month | screen |
| AC-8 | req-73/playCalendar.test.tsx | AC-8: loading indicator; error + Try again; server error without details; month buttons after error | screen |

## Older tests changed
`app/__tests__/acceptance/req-6/tabs.test.tsx` (all three criteria are in `agent-in/replaced-criteria.md`):
- REQ-6 AC-1 "Play calendar screen displayed at start ... centred": before: title text centred on both axes. Now: tab selected, the `Previous month` button (calendar) is shown, heading "Play calendar" still present; centring no longer asserted.
- REQ-6 AC-3 "tapping Play calendar returns to the Play calendar screen": before: `titleOf('Play calendar')`. Now: the calendar (`Previous month` button) is shown and the tab is selected. The part about other tabs not showing a "Play calendar" title is unchanged.
- REQ-6 AC-5 "no text other than the screen name and the tab labels": loop now covers only `My replacements` (Play calendar removed).
Other REQ-6 tests (colours, insets, sizes) are unchanged; they keep passing only if the Play calendar screen keeps its heading "Play calendar" (see public surface). Tell me if the owner does not want that heading.

## Not automatable (manual checks)
- AC-3 and AC-4 in SQL: the tests use a fake server that applies the rules of the design's SQL. The real `my_plays` / `play_player_names` must be checked by the owner after applying the migration (team with season mid-month, inactive team, team of another member, a guessed team id for names returns nothing).
- Calendar fits the screen in portrait and landscape on iOS and Android; pop-up readable and closable; text scales with system text size.
- Plays and player lists match My Teams for the same teams.

## Mocks and fixtures
- `app/__tests__/helpers/playsMock.ts`: `backend.client` (`auth`, `rpc`, failing `from`), `playTeam()` fixture, failure switches (`playsFails`, `namesFails`) and `playsGate` for the loading state.
- Fixed "today" 2026-06-15 (Monday) via fake timers that fake `Date` only; two tests use 2026-12-10 and 2026-01-15.
