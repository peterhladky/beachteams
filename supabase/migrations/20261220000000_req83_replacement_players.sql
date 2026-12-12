-- REQ-83: replacements in the play pop-up, and what a replacement player can see.
-- Replaces the unmerged files 20261217000000, 20261218000000 and 20261219000000 and is safe to run
-- on a database where any of them was already applied. No table or policy change. Applied by a human.
--
-- Access rule: team members see their team's plays. Someone who is not a member but holds a replacement
-- place sees that one play (team AND date): in the calendar, its players and its replacements.
--
-- Rollback: drop function public.play_replacements(uuid, date), public.play_player_names(uuid, date),
--   public.my_plays(int, int), public.holds_replacement_place(uuid, date);
--   then recreate my_plays and play_player_names from 20261213000000_req73_my_plays.sql.

-- Private helper: does the logged-in user hold a place for this play? Not callable by clients.
create or replace function public.holds_replacement_place(p_team uuid, p_play_date date)
returns boolean
language sql security definer set search_path = '' stable as $$
  select exists (
    select 1
    from public.replacement_offers o
    join public.replacement_offer_applications a on a.offer_id = o.id
    join public.teams t on t.id = o.team_id
    where o.team_id = p_team
      and o.play_date = p_play_date
      and a.user_id = (select auth.uid())
      and t.active
  );
$$;
revoke all on function public.holds_replacement_place(uuid, date) from public, anon, authenticated;

-- Display names of the members who hold a place for one play.
create or replace function public.play_replacements(p_team uuid, p_play_date date)
returns table (name text)
language plpgsql security definer set search_path = '' stable as $$
begin
  if (select auth.uid()) is null then raise exception 'not authenticated'; end if;
  if p_team is null or p_play_date is null then return; end if;
  if not (public.is_team_member(p_team) or public.holds_replacement_place(p_team, p_play_date)) then return; end if;
  return query
    select r.name from (
      select p.username as name, a.user_id, min(a.created_at) as first_at
      from public.replacement_offers o
      join public.replacement_offer_applications a on a.offer_id = o.id
      join public.profiles p on p.id = a.user_id
      where o.team_id = p_team and o.play_date = p_play_date
      group by a.user_id, p.username
    ) r
    order by r.first_at, lower(r.name);
end $$;
revoke all on function public.play_replacements(uuid, date) from public, anon;
grant execute on function public.play_replacements(uuid, date) to authenticated;

-- Team players. Members need only the team; a replacement player must name the play date they hold.
drop function if exists public.play_player_names(uuid);
drop function if exists public.play_player_names(uuid, date);
create function public.play_player_names(p_team uuid, p_play_date date default null)
returns table (name text, is_owner boolean, is_external boolean)
language plpgsql security definer set search_path = '' stable as $$
begin
  if (select auth.uid()) is null then raise exception 'not authenticated'; end if;
  -- others get an empty result, so the existence of a team is not revealed
  if not (public.is_team_member(p_team) or public.holds_replacement_place(p_team, p_play_date)) then return; end if;
  return query
    select n.name, n.is_owner, n.is_external
    from (
      select p.username as name, (tm.role = 'owner') as is_owner, false as is_external
      from public.team_members tm
      join public.profiles p on p.id = tm.user_id
      where tm.team_id = p_team
      union all
      select e.name, false, true
      from public.team_external_players e
      where e.team_id = p_team
    ) n
    order by n.is_owner desc, n.is_external, lower(n.name);
end $$;
revoke all on function public.play_player_names(uuid, date) from public, anon;
grant execute on function public.play_player_names(uuid, date) to authenticated;

-- Play calendar: my teams' plays, plus single plays of other teams where I hold a replacement place.
-- The return type gains as_replacement, so the function is dropped and recreated.
drop function if exists public.my_plays(int, int);
create function public.my_plays(p_year int, p_month int)
returns table (play_date date, team_id uuid, place text, court text, start_time time, end_time time,
               as_replacement boolean)
language plpgsql security definer set search_path = '' stable as $$
declare
  v_uid uuid := (select auth.uid());
  v_first date;
  v_last date;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if p_year is null or p_month is null or p_year not between 1000 and 9999 or p_month not between 1 and 12 then
    raise exception 'invalid month';
  end if;
  v_first := make_date(p_year, p_month, 1);
  v_last := (v_first + interval '1 month - 1 day')::date;
  return query
    select x.play_date, x.team_id, x.place, x.court, x.start_time, x.end_time, x.as_replacement
    from (
      select d::date as play_date, t.id as team_id, t.place, t.court, t.start_time, t.end_time,
             false as as_replacement
      from public.teams t
      join public.team_members tm on tm.team_id = t.id and tm.user_id = v_uid
      cross join lateral generate_series(
        greatest(v_first, t.season_start)::timestamp,
        least(v_last, t.season_end)::timestamp,
        interval '1 day'
      ) d
      where t.active
        and extract(isodow from d)::int = t.weekday   -- 1 = Monday, as in teams.weekday
      union   -- also removes duplicates when several offers of one play are mine
      select o.play_date, t.id, t.place, t.court, t.start_time, t.end_time, true
      from public.replacement_offers o
      join public.replacement_offer_applications a on a.offer_id = o.id and a.user_id = v_uid
      join public.teams t on t.id = o.team_id
      where t.active
        and o.play_date between v_first and v_last
        and not public.is_team_member(t.id)   -- a member already has the play above
    ) x
    order by 1, 5, 3;
end $$;
revoke all on function public.my_plays(int, int) from public, anon;
grant execute on function public.my_plays(int, int) to authenticated;
