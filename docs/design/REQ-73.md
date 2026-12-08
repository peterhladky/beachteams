# Design: REQ-73 Show my plays in a month calendar on the Play calendar tab

Status: draft   Risk: high   Requirement: #73

## 1. Context and goal
The Play calendar tab (now `PlaceholderScreen`) shows a Monday-first month calendar. Each active team of the member produces one "play" on every date of the shown month that falls on the team's weekday between season start and season end (AC-1 to AC-5). Tapping a play opens a pop-up with the team's player names (AC-6). Loading, empty and error states are covered (AC-7, AC-8). No new table, no new dependency, no new permission, no migration.

## 2. Options considered
| Option | Pros | Cons |
|---|---|---|
| A (chosen) | Read the member's active teams once (existing `teams` select policy, RLS already limits rows to own teams) including `season_start`/`season_end`; compute plays in the app with a pure function; players via existing `team_players` RPC + external names, loaded on tap | No database change, so nothing to apply; plays are never stored; one request per screen visit, month navigation is instant and offline-safe once loaded; logic is unit-testable |
| B | New SQL function `my_plays(p_from, p_to)` returning the plays | Needs a migration and a human to apply it; duplicates date logic in SQL; no benefit because the schedule is tiny (about 10 teams) |

## 3. Decision
Option A. The data needed (`weekday`, `start_time`, `end_time`, `place`, `court`, `season_start`, `season_end`, `active`) is already readable by team members through the `teams_select_members` policy (REQ-33). The calendar loads all active teams once, then derives plays for whichever month is shown, so previous/next never hits the network (AC-5). Player names reuse `listTeamPlayers` (same list as My Teams, AC-6 and the manual check). The calendar is hand-built from `View`/`Text`/`Pressable` and `Modal` (React Native core), so no calendar library is needed.

## 4. App changes
- Screens / routes / navigation: `app/src/app/(tabs)/index.tsx` stays thin and renders `<PlayCalendarScreen />` instead of `PlaceholderScreen`. No new route. The pop-up is a `Modal` inside the screen, not a route.
- Components, hooks, services:
  - `app/src/lib/plays.ts` (new, pure, no Date-timezone surprises): `parseIsoDate('YYYY-MM-DD')` into `{y,m,d}` (no `new Date(string)`, to avoid UTC shifts); `playsForMonth(teams, year, month)` returns `Record<dayOfMonth, Play[]>`, where a day gets a play when `isoWeekday(y,m,d) === team.weekday` and `seasonStart <= date <= seasonEnd` (inclusive; compare as ISO strings) (AC-2, AC-3); `monthGrid(year, month)` returns weeks of 7 cells starting Monday with leading/trailing blanks (AC-1); `shiftMonth(year, month, delta)` handles year rollover (AC-5); `formatTime('HH:MM:SS')` returns `HH:MM`. A `Play` has `teamId`, `place`, `court`, `startTime`, `endTime`; plays of a day are sorted by start time, then place.
  - `app/src/services/teams.ts`: add `listCalendarTeams(): Promise<{ ok: true; teams: CalendarTeam[] } | { ok: false }>` selecting `id, place, court, weekday, start_time, end_time, season_start, season_end` from `teams` with `.eq('active', true)` (AC-4; RLS handles membership). Never throws; same `logDevError`. Extend `listTeamPlayers(teamId, options?: { withContact?: boolean })`; default stays unchanged, with `withContact: false` the external query selects `name` only so contact details are never fetched for the calendar pop-up (NFR: no contact details shown, even to a team owner).
  - `app/src/hooks/usePlayCalendar.ts` (new): state `loading | error | ready(teams)`; loads on focus (`useFocusEffect`, with the same "ignore late answer" guard as `useMyTeams`); `retry`; holds shown `{year, month}` (initially from `new Date()` local, injected-friendly for tests) and `prev`/`next`.
  - `app/src/components/PlayCalendarScreen.tsx` (new): title, month header ("December 2026") with "Previous month" / "Next month" buttons (`accessibilityRole="button"`, labelled, min 48 dp), weekday header row Mon..Sun, grid. Today's cell gets a border plus the text "today" in its accessibility label (not colour alone). Each play is a `Pressable` (`accessibilityRole="button"`, label e.g. "Beach Club, court 3, 19:00 to 21:00") showing place/court and "19:00-21:00"; cells grow with content and text uses default font scaling, so large text works; play entries wrap. Hidden when the tab is not focused like `MyTeamsScreen`.
  - `app/src/components/PlayPlayersModal.tsx` (new): `Modal` (`transparent`, `onRequestClose` closes, Android back works) with a "Close" button, title (place/court/time) and the player list loaded via `listTeamPlayers(teamId, { withContact: false })`. Reuses `TeamPlayers` for loading/error/"Try again"; to meet the no-contact rule, `TeamPlayers` renders the contact only when `player.contact` is non-null, which is guaranteed null with `withContact: false`.
  - `app/src/constants/teamTexts.ts` (or a new `calendarTexts.ts`): short friendly texts: title "Play calendar", previous/next labels, `noPlays` ("No plays this month."), `loadError` ("We could not load your plays. Try again."), "Close", weekday short names.
- State handling:
  - Loading: `ActivityIndicator` with label; calendar frame hidden or shown dimmed (AC-8).
  - Error: friendly text + "Try again" calling `retry` (AC-8). No connection is the same error; nothing cached.
  - Ready with no plays in the shown month: calendar still shown plus the `noPlays` message (AC-7). This includes members with no teams.
  - Pop-up players: own loading/error/retry state; closing resets it.

## 5. Data and backend (Supabase)
- Tables / columns: none new, none changed.
- Row Level Security: no change. `teams` and `team_members` keep the select-for-members policies and no client write policies (REQ-33); `team_external_players` keeps select-for-members and `team_external_contacts` owner-only (REQ-41). The app queries only through `getSupabase()` in `services/teams.ts`; components never build queries. A non-member sees no team rows, hence no plays and no names (AC-4). `team_players` stays executable by `authenticated` only and returns only username and role.
- Storage buckets, auth impact: none; publishable key and the user session only.
- Migration plan: none.

## 6. Dependencies and permissions
- New packages: none (calendar built with React Native core, `Modal` included).
- New app permissions: none.

## 7. Threats and mitigations
- Broken access control: all reads go through existing RLS-protected tables/RPC; the app never sends a user id. A guessed team id in the pop-up call returns nothing for non-members.
- Information disclosure: pop-up shows names only; `withContact: false` avoids even fetching external contacts. No ids or e-mails in the UI. Dev logging only code and message.
- Data correctness: date maths avoids `new Date('YYYY-MM-DD')` (UTC parsing would shift days); weekday computed from y/m/d and compared with the stored 1 = Monday convention; season bounds inclusive.
- Denial of service / abuse: one query per visit plus one per opened pop-up; about 10 teams; at most 6 weeks x 7 days of computation.
- Injection, secrets: no free text input, no dynamic SQL, no secrets.

## 8. Test strategy hints (for the Test Designer)
- Unit (`lib/plays.ts`, pure): `monthGrid` starts on Monday and has correct leading blanks (AC-1); `playsForMonth` weekday match, inclusive season start/end, days outside season empty (AC-2, AC-3); two teams on one day; year rollover with `shiftMonth` Dec to Jan and Jan to Dec (AC-5); leap year February; `formatTime`.
- Unit (`services/teams.ts`, mocked Supabase client): `listCalendarTeams` filters `active = true`, maps rows, returns `ok:false` on error/throw (AC-4, AC-8); `listTeamPlayers` with `withContact:false` does not select `team_external_contacts`.
- Screen tests of `PlayCalendarScreen` with `services/teams` mocked and fake timers/system time set (e.g. `jest.useFakeTimers().setSystemTime`) and `expo-router` mocked as in existing screen tests:
  - AC-1: current month title, today marked (label contains "today"), headers Mon..Sun in order.
  - AC-2/AC-3/AC-4: plays only on matching days and within the season; mocked service returns only active teams, so inactive/non-member teams are covered by the service test.
  - AC-5: press "Previous month"/"Next month", including across a year boundary.
  - AC-6: tap a play, the pop-up lists the mocked names (owner marker as in My Teams), no contact text even when mocked data has it, "Close" closes it.
  - AC-7: ready with no plays in the month shows the calendar and the friendly message.
  - AC-8: loading indicator; `{ ok: false }` shows error + "Try again", pressing it calls the service again and shows the calendar.
  - Replaced REQ-6 tests (AC-1, Play calendar part of AC-3 and AC-5) are updated by the Test Designer, since the requirement approves it.
- Not automatable: landscape/portrait fit on devices, pop-up readability, match with My Teams, RLS behaviour. A human checks them on a phone.

## 9. Rollout and rollback
Ships as an app-only change; no migration, no order constraints. Rollback: revert the app PR; the placeholder returns. No data is created or changed, so nothing needs undoing.

## 10. Open questions
None
