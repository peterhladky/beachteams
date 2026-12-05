# Design: REQ-33 Create a team and show it in the My Teams list

Status: draft   Risk: high   Requirement: #33

## 1. Context and goal
A logged-in member creates a team from "My Teams" (AC-2, AC-5) and sees their active teams in a simple list, newest first (AC-1, AC-6, AC-7). The owner is set by the server, never by the client. Validation (AC-3, AC-4) and failure handling (AC-8) happen in the app; the database repeats the checks. Editing, members other than the owner, sorting and the inactive switch are out of scope.

## 2. Options considered
| Option | Pros | Cons |
|---|---|---|
| A (chosen) | Tables `teams` + `team_members`; one RPC `create_team` inserts both rows atomically with `auth.uid()` as owner; list reads through RLS | Two tables and a SQL function in the first PR |
| B | One `teams` table with `owner_id`, members added later | Rework of RLS and "number of players" in follow-ups 2-4; player count would be faked |

## 3. Decision
Option A. `team_members` is needed anyway for the follow-ups and gives a real player count (owner = first player). Clients have no insert/update/delete rights on either table; the only write path is the `create_team` function, which takes the owner from `auth.uid()`. The list is a plain select; RLS decides which teams a member sees. Date and time inputs use the Expo-supported `@react-native-community/datetimepicker` (AC-2 and the manual checks require pickers; it is included in Expo Go).

## 4. App changes
- Screens / routes:
  - `app/src/app/(tabs)/my-teams.tsx` (thin): renders the list screen.
  - `app/src/app/add-team.tsx` (thin, new route): renders the form; header "Add Team". Registered in `app/src/app/_layout.tsx` inside the `Stack.Protected guard={loggedIn}` block, next to `(tabs)`. After a successful save: `router.back()`.
- Components, hooks, services:
  - `app/src/constants/teamTexts.ts`: English texts (labels, errors, empty state).
  - `app/src/lib/teamValidation.ts`: pure `validateTeam(values) -> errors per field` (required, place max 2 words / 30 chars, court max 2, year 4 digits, end time after start, end date not before start, charge >= 0 with at most 2 decimals; comma or dot accepted).
  - `app/src/lib/teamFormat.ts`: pure formatting, e.g. `S/26`, `Slávia/3`, `Mon`, `18:00 - 19:30`.
  - `app/src/services/teams.ts`: `listMyTeams()` and `createTeam(values)` returning a result object (`ok` / `network` / `unknown`), Supabase loaded lazily like `services/registration.ts`; components never build queries.
  - `app/src/hooks/useMyTeams.ts`: state `loading | error | ready(list)`, reload via `useFocusEffect` (from `expo-router`) so the list refreshes when returning from the form (AC-6) without manual reload.
  - `app/src/components/TeamForm.tsx`, `DateTimeField.tsx` (button showing the chosen value, opens the picker, label + role), `TeamListItem.tsx`.
- State handling:
  - List: loading indicator; empty state message with "Add Team" button at the top (AC-1; the button is also shown when the list is not empty); error state with "Try again" when the fetch fails (no stale or empty data shown, NFR offline).
  - Form: season as two selectable options (Winter/Summer), day as seven options, year text input preset to the current year, place, court, charges as text inputs (decimal keyboard). Errors are shown next to each field and announced (`accessibilityLiveRegion`/`role="alert"`). Save button disabled with spinner while saving. On failure the form stays with values kept and a friendly message (AC-8). Form in a `ScrollView` with `KeyboardAvoidingView`; no fixed heights so large text works.
  - Dates are held as local `YYYY-MM-DD`, times as `HH:MM` strings (no UTC conversion, avoids date shifts).

## 5. Data and backend (Supabase)
Migration `supabase/migrations/20261205000000_req33_teams.sql` (additive, written by the developer, applied by a human):

```sql
create table public.teams (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  season text not null check (season in ('winter','summer')),
  year smallint not null check (year between 1000 and 9999),
  place text not null check (char_length(place) between 1 and 30 and place ~ '^\S+( \S+)?$'),
  court text not null check (char_length(court) between 1 and 2),
  weekday smallint not null check (weekday between 1 and 7),   -- 1 = Monday
  start_time time not null,
  end_time time not null,
  season_start date not null,
  season_end date not null,
  total_charge numeric(8,2) check (total_charge >= 0),
  charge_per_person numeric(8,2) check (charge_per_person >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (end_time > start_time),
  check (season_end >= season_start)
);

create table public.team_members (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','player')),
  created_at timestamptz not null default now(),
  primary key (team_id, user_id)
);
create index team_members_user_idx on public.team_members (user_id);

-- Helper avoids recursive RLS: true when the logged-in member belongs to the team
create function public.is_team_member(team uuid) returns boolean
language sql security definer set search_path = '' stable as $$
  select exists (select 1 from public.team_members
                 where team_id = team and user_id = (select auth.uid()));
$$;
revoke all on function public.is_team_member(uuid) from public, anon;
grant execute on function public.is_team_member(uuid) to authenticated;

-- Only write path: owner comes from auth.uid(), both rows in one transaction
create function public.create_team(
  p_season text, p_year smallint, p_place text, p_court text, p_weekday smallint,
  p_start_time time, p_end_time time, p_season_start date, p_season_end date,
  p_total_charge numeric, p_charge_per_person numeric
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  insert into public.teams (owner_id, season, year, place, court, weekday, start_time, end_time,
                            season_start, season_end, total_charge, charge_per_person)
    values (v_uid, p_season, p_year, trim(p_place), trim(p_court), p_weekday, p_start_time, p_end_time,
            p_season_start, p_season_end, p_total_charge, p_charge_per_person)
    returning id into v_id;
  insert into public.team_members (team_id, user_id, role) values (v_id, v_uid, 'owner');
  return v_id;
end $$;
revoke all on function public.create_team(text, smallint, text, text, smallint, time, time, date, date, numeric, numeric) from public, anon;
grant execute on function public.create_team(text, smallint, text, text, smallint, time, time, date, date, numeric, numeric) to authenticated;

alter table public.teams enable row level security;
alter table public.team_members enable row level security;
revoke all on public.teams, public.team_members from anon;

create policy teams_select_members on public.teams
  for select to authenticated using (public.is_team_member(id));
create policy team_members_select_members on public.team_members
  for select to authenticated using (public.is_team_member(team_id));
-- No insert/update/delete policies: default deny for clients.
```

- RLS summary: select on `teams` and `team_members` only for members of that team (today only the owner); nobody can insert, update or delete directly; `anon` has no access. Tests with two accounts check isolation (manual check in the requirement).
- List query (service): `from('teams').select('id, season, year, place, court, weekday, start_time, end_time, team_members(count)').eq('active', true).order('created_at', { ascending: false })`. No owner filter in the client; RLS limits rows (AC-7).
- Creation: `supabase.rpc('create_team', {...})`; empty charges are sent as `null`.
- Storage buckets: none. Auth impact: none; only the existing session is used. Public key only; no service-role key.
- Migration plan: additive (new tables/functions only), no changes to existing tables.
- Note for later: `on delete cascade` on `owner_id` follows the SPEC rule that cancelling an account removes the member's data; how this affects other members of the team must be decided in the future account/"Manage Teams" requirements.

## 6. Dependencies and permissions
- New package: `@react-native-community/datetimepicker` - time and calendar pickers (AC-2). Native code, but included in Expo Go (checked in the Expo SDK 58 docs); widely used, maintained; Expo recommends version 9.2.1 for SDK 58. Install: `cd app` then `npx expo install @react-native-community/datetimepicker`.
- New app permissions: none.

## 7. Threats and mitigations
- Broken access control / spoofing the owner: no client write policies; `create_team` takes the owner from `auth.uid()` and rejects anonymous calls; `anon` has no table or function rights.
- Information disclosure: select policies limited to team members; the helper function is `security definer` with a fixed `search_path` and only returns a boolean; no personal data beyond the user id is stored.
- Injection: only parameterized RPC/select calls via the Supabase client; the database re-validates all fields with check constraints.
- Abuse/spam: a member could create many teams; accepted for a closed community of at most 50 members, not limited in this requirement.
- Secrets: none added; no logging of form values.

## 8. Test strategy hints (for the Test Designer)
- Unit (`teamValidation`, `teamFormat`): AC-3 and AC-4 (every rule and boundary: 2 vs 3 words, 30 vs 31 chars, court 2 vs 3, year 3/4/5 digits, end = start, end date = start date, charge `-1`, `1.234`, `1.5`, `1,5`, empty).
- Screen tests with a mocked `services/teams` (or mocked Supabase client) and mocked `expo-router` navigation and mocked `@react-native-community/datetimepicker`:
  - AC-1 empty state and "Add Team" button; AC-6/AC-7 list rows show `S/26`, `Slávia/3`, short day, `start - end`, player count 1; only what the service returns is listed; refresh on focus.
  - AC-2 form fields exist and year is preset to the current year; AC-3/AC-4 errors next to fields and the service is not called; AC-5 service called with empty charges as `null` and no owner value in the payload; AC-8 service failure keeps values, shows a friendly message, list unchanged.
  - Loading and list-fetch error states.
- Not automatable: RLS isolation between two accounts and the real pickers (manual checks in the requirement); SQL is reviewed by the human before applying.

## 9. Rollout and rollback
Order: (1) owner installs the package, (2) human applies the migration in Supabase, (3) merge and ship the app. The app change alone shows an error state if the tables are missing.
Rollback: revert the app PR; then, if needed, `drop function public.create_team(...); drop function public.is_team_member(uuid); drop table public.team_members; drop table public.teams;`. This deletes all created teams; the data is only test data before release. If real teams exist, export them first. Dropping does not affect `profiles`.

## 10. Open questions
None
