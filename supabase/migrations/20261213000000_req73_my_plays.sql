-- REQ-73: plays (weekly occurrences of a team) of one month, and the player names of one team.
-- Read-only functions, no new table. Access is limited to members of the team via auth.uid().

create function public.my_plays(p_year int, p_month int)
returns table (play_date date, team_id uuid, place text, court text, start_time time, end_time time)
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
    select d::date, t.id, t.place, t.court, t.start_time, t.end_time
    from public.teams t
    join public.team_members tm on tm.team_id = t.id and tm.user_id = v_uid
    cross join lateral generate_series(
      greatest(v_first, t.season_start)::timestamp,
      least(v_last, t.season_end)::timestamp,
      interval '1 day'
    ) d
    where t.active
      and extract(isodow from d)::int = t.weekday   -- 1 = Monday, as in teams.weekday
    order by 1, t.start_time, t.place;
end $$;
revoke all on function public.my_plays(int, int) from public, anon;
grant execute on function public.my_plays(int, int) to authenticated;

create function public.play_player_names(p_team uuid)
returns table (name text, is_owner boolean, is_external boolean)
language plpgsql security definer set search_path = '' stable as $$
begin
  if (select auth.uid()) is null then raise exception 'not authenticated'; end if;
  -- non-members get an empty result, so the existence of a team is not revealed
  if not public.is_team_member(p_team) then return; end if;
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
revoke all on function public.play_player_names(uuid) from public, anon;
grant execute on function public.play_player_names(uuid) to authenticated;
