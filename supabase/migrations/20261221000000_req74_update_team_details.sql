-- REQ-74: the owner of a team can change its schedule and its two charges on the Edit team screen.
-- Additive: one function, no table or column change; teams still has no insert/update/delete policy.
-- The owner is read from auth.uid(), never from a parameter. Only seven columns are changed:
-- weekday, start/end time, season start/end date, total_charge, charge_per_person.
-- Season, year, place, court, active and owner_id cannot be changed through it.
-- The same generic error is raised for "not the owner" and "no such team".
-- update_team_schedule (REQ-58) stays so already installed apps keep working.

create function public.update_team_details(
  p_team uuid,
  p_weekday smallint,
  p_start_time time,
  p_end_time time,
  p_season_start date,
  p_season_end date,
  p_total_charge numeric,
  p_charge_per_person numeric
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_rows int;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  if p_weekday is null or p_weekday not between 1 and 7
     or p_start_time is null or p_end_time is null
     or p_season_start is null or p_season_end is null
     or p_end_time <= p_start_time
     or p_season_end < p_season_start
     or p_total_charge < 0 or p_charge_per_person < 0
     or p_total_charge >= 1000000 or p_charge_per_person >= 1000000 then
    raise exception 'invalid team data';
  end if;
  update public.teams
     set weekday = p_weekday,
         start_time = p_start_time,
         end_time = p_end_time,
         season_start = p_season_start,
         season_end = p_season_end,
         total_charge = p_total_charge,
         charge_per_person = p_charge_per_person
   where id = p_team and owner_id = v_uid;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'not found or not owner';
  end if;
end
$$;

revoke all on function public.update_team_details(uuid, smallint, time, time, date, date, numeric, numeric) from public, anon;
grant execute on function public.update_team_details(uuid, smallint, time, time, date, date, numeric, numeric) to authenticated;

-- Rollback: drop function public.update_team_details(uuid, smallint, time, time, date, date, numeric, numeric);
