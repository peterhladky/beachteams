# Design: REQ-73 Show my plays in a month calendar on the Play calendar tab

Status: draft   Risk: high   Requirement: #73

## 1. Context and goal
The Play calendar tab (placeholder from REQ-6) becomes a month calendar of all plays of the member's active teams. A play is one weekly occurrence of a team between season start and season end. Tapping a play opens a pop-up with the player names. Covers AC-1 to AC-8. Per the owner's rework decision, the plays of a month are **calculated in the database**, so the phone only receives the rows it displays.

## 2. Options considered
| Option | Pros | Cons |
|---|---|---|
| A (chosen) DB function `my_plays(year, month)` returns one row per play of that month; a second function returns names for one team on tap | Minimal data to the phone; access control and date logic in one place; no new table, no package | Needs a network call per month change; date logic is tested only via mocked rows in app tests |
| B App fetches all teams and computes dates | No new SQL | Rejected by the owner (phone work, more data) |

## 3. Decision
Option A. Two new read-only SQL functions (`security definer`, `search_path = ''`, authenticated only). The month grid (weeks, Monday first, today marker) is laid out in the app from the month number alone; this is display layout, not play calculation. Plays come only from the database. No new package: the grid is plain React Native views and a `Modal` for the pop-up.

## 4. App changes
- Route: `app/src/app/(tabs)/index.tsx` stays thin and renders `PlayCalendarScreen` (replaces `PlaceholderScreen` there).
- `app/src/components/PlayCalendarScreen.tsx`: header with month/year title, "previous month" and "next month" buttons (role button, labels), weekday headers Mon..Sun, day cells in a 7-column grid. Today is marked with a border plus bold text and an accessibility label "today" (not colour alone). Each play in a cell is a `Pressable` (role button, label e.g. "Play at <place> court <court>, 18:00 to 19:30") showing place/court and start-end time; cells scroll/shrink with text size (cell min height grows, long text wraps). Wrapped in a `ScrollView` so portrait and landscape fit.
- `app/src/components/PlayPlayersModal.tsx`: RN `Modal` listing player names, loading/error states, "Close" button (role button).
- `app/src/lib/calendarGrid.ts`: pure function: `(year, month, today) -> weeks of day cells` (Monday first, leading/trailing blanks). Also `shiftMonth(year, month, delta)` handling year boundaries (AC-5).
- `app/src/hooks/usePlayCalendar.ts`: holds shown year/month (initially current), loads plays via the service on focus and on month change, ignores stale answers (same `latest` ref pattern as `useMyTeams`); states `loading | error | ready`; `retry`.
- `app/src/hooks/usePlayPlayers.ts`: loads names for the tapped team (loading/error/ready, retry).
- `app/src/services/plays.ts`: `listPlays(year, month)` calls `rpc('my_plays', { p_year, p_month })`; `listPlayNames(teamId)` calls `rpc('play_player_names', { p_team })`. Same `{ ok }` result style, lazy `client()`, dev-only error logging as `services/teams.ts`.
- `app/src/constants/playTexts.ts`: friendly texts (empty month "No plays this month.", error, "Try again", "Previous month", "Next month", "Close", "Today").
- States: loading -> `ActivityIndicator` with label; error (also when offline, since the call fails) -> short message + "Try again" (AC-8); ready with zero plays -> calendar plus empty message (AC-7). The calendar grid stays visible during loading/error so navigation still works. Content renders only when the tab is focused (as `MyTeamsScreen`).
- Time display: start/end come as `HH:MM:SS`; trim to `HH:MM`.

## 5. Data and backend (Supabase)
- Tables: **none new**. Reads `teams`, `team_members`, `team_external_players`, `profiles`.
- Functions (SQL sketch, final migration `supabase/migrations/<ts>_req73_my_plays.sql`):

```sql
create function public.my_plays(p_year int, p_month int)
returns table (play_date date, team_id uuid, place text, court text, start_time time, end_time time)
language plpgsql security definer set search_path = '' stable as $$
declare v_uid uuid := (select auth.uid()); v_first date; v_last date;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if p_year not between 1000 and 9999 or p_month not between 1 and 12 then
    raise exception 'invalid month';
  end if;
  v_first := make_date(p_year, p_month, 1);
  v_last  := (v_first + interval '1 month - 1 day')::date;
  return query
    select d::date, t.id, t.place, t.court, t.start_time, t.end_time
    from public.teams t
    join public.team_members tm on tm.team_id = t.id and tm.user_id = v_uid
    cross join lateral generate_series(greatest(v_first, t.season_start),
                                       least(v_last, t.season_end), interval '1 day') d
    where t.active
      and extract(isodow from d)::int = t.weekday      -- 1 = Monday, as in teams.weekday
    order by d, t.start_time, t.place;
end $$;
revoke all on function public.my_plays(int, int) from public, anon;
grant execute on function public.my_plays(int, int) to authenticated;

create function public.play_player_names(p_team uuid)
returns table (name text, is_owner boolean, is_external boolean)
language plpgsql security definer set search_path = '' stable as $$
begin
  if (select auth.uid()) is null then raise exception 'not authenticated'; end if;
  if not public.is_team_member(p_team) then return; end if;   -- non-members: empty, existence not revealed
  return query
    select p.username, tm.role = 'owner', false
      from public.team_members tm join public.profiles p on p.id = tm.user_id
      where tm.team_id = p_team
    union all
    select e.name, false, true from public.team_external_players e where e.team_id = p_team
    order by 2 desc, 3, 1;   -- owner first, then app users, then external, by name
end $$;
revoke all on function public.play_player_names(uuid) from public, anon;
grant execute on function public.play_player_names(uuid) to authenticated;
```
  (Developer: verify `order by` over `union all` compiles; wrap in a subquery if needed. Compare lower-case ordering with `team_players`.)
- RLS: no table changes; existing policies stay (default deny, select only for team members). The functions run as definer but filter strictly by `auth.uid()` membership; `anon` has no execute. `play_player_names` returns names only, never contact values (unlike `team_external_contacts`, not touched). It returns no e-mail, id or contact.
- Bounds: at most ~31 days x teams of the member per call, so result size is small.
- Migration plan: additive (two new functions), no data change.

## 6. Dependencies and permissions
- New packages: none. New app permissions: none.

## 7. Threats and mitigations
- Broken access control: plays only through `team_members` join on `auth.uid()`; names only after `is_team_member`; non-members get an empty result, so a guessed team id reveals nothing. Inactive teams excluded server-side (AC-4).
- Information disclosure: names only, no contacts, ids or e-mails of external players; the app never queries `team_external_contacts` for this feature.
- Injection: parameters are typed (`int`, `uuid`); no dynamic SQL.
- DoS/abuse: month range validated; the work per call is bounded by the member's own teams x 31 days.
- Secrets: only the publishable key through `getSupabase()`; no service role anywhere.

## 8. Test strategy hints (for the Test Designer)
- Mock `../services/plays` (or the Supabase client `rpc`) in screen tests. Screen tests: AC-1 (current month title, today marked, Monday-first headers; use fake timers/fixed date), AC-2 (rows rendered on the right day with place, court, times), AC-5 (previous/next call `listPlays` with the shifted year/month incl. Dec -> Jan and Jan -> Dec), AC-6 (tap play -> modal lists names, Close hides it), AC-7 (empty rows -> calendar plus message), AC-8 (pending -> indicator; rejected/`ok:false` -> message + "Try again" reloads).
- Unit tests: `calendarGrid` (Monday start, leap February, 5- and 6-week months) and `shiftMonth`.
- AC-3 and AC-4 are enforced in SQL; screen tests can only check that the app shows exactly what the service returns and sends the right month. The SQL itself is a manual check by the owner after applying the migration (e.g. a team with season in the middle of the month, an inactive team, a team of another member).
- Existing REQ-6 acceptance tests replaced as stated in the requirement (AC-1, AC-3, AC-5 for the Play calendar tab) are handled by the Test Designer.

## 9. Rollout and rollback
- Order: human applies the migration, then the app version is shipped. An app without the functions shows the error state only.
- Rollback: `drop function public.my_plays(int, int); drop function public.play_player_names(uuid);` and revert the app PR. No data is created or changed, so nothing is lost.

## 10. Open questions
None
