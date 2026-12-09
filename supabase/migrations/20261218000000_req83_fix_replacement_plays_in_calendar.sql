-- REQ-83 fix: a play where I hold a replacement place appears in my Play calendar, even when I am not in that team.
-- Additive: two functions are replaced with the same signatures and return types, no table or policy change.
-- Applied by a human. Rollback: recreate the two functions from their earlier migrations.

create or replace function public.my_plays(p_year int, p_month int)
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
    select x.play_date, x.team_id, x.place, x.court, x.start_time, x.end_time
    from (
      select d::date as play_date, t.id as team_id, t.place, t.court, t.start_time, t.end_time
      from public.teams t
      join public.team_members tm on tm.team_id = t.id and tm.user_id = v_uid
      cross join lateral generate_series(
        greatest(v_first, t.season_start)::timestamp,
        least(v_last, t.season_end)::timestamp,
        interval '1 day'
      ) d
      where t.active
        and extract(isodow from d)::int = t.weekday   -- 1 = Monday, as in teams.weekday
      union
      -- plays of other teams where I took a place in a replacement offer
      select o.play_date, t.id, t.place, t.court, t.start_time, t.end_time
      from public.replacement_offers o
      join public.replacement_offer_applications a on a.offer_id = o.id and a.user_id = v_uid
      join public.teams t on t.id = o.team_id
      where t.active
        and o.play_date between v_first and v_last
    ) x
    order by 1, 5, 3;
end $$;

-- Team players: also for someone who holds a replacement place for that play date.
create or replace function public.play_player_names(p_team uuid)
returns table (name text, is_owner boolean, is_external boolean)
language plpgsql security definer set search_path = '' stable as $$
begin
  if (select auth.uid()) is null then raise exception 'not authenticated'; end if;
  -- others get an empty result, so the existence of a team is not revealed
  if not (public.is_team_member(p_team) or exists (
    select 1 from public.replacement_offers o
    join public.replacement_offer_applications a on a.offer_id = o.id
    where o.team_id = p_team and a.user_id = (select auth.uid())
  )) then return; end if;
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

-- Grants stay as before (create or replace keeps them); stated again for clarity.
revoke all on function public.my_plays(int, int) from public, anon;
grant execute on function public.my_plays(int, int) to authenticated;
revoke all on function public.play_player_names(uuid) from public, anon;
grant execute on function public.play_player_names(uuid) to authenticated;
