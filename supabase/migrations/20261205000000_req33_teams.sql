-- REQ-33: teams and their members. Copied from the approved design note docs/design/REQ-33.md.
-- Additive only. Applied by a human, never by an agent.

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
