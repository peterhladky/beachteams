-- REQ-58: the owner of a team can change its schedule (weekday, start/end time, season start/end date).
-- Additive: one function, no table or column change; teams still has no insert/update/delete policy.
-- The owner is read from auth.uid(), never from a parameter; only the five schedule columns are changed.
-- The same generic error is raised for "not the owner" and "no such team".

create function public.update_team_schedule(
  p_team uuid,
  p_weekday smallint,
  p_start_time time,
  p_end_time time,
  p_season_start date,
  p_season_end date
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
     or p_season_end < p_season_start then
    raise exception 'invalid schedule';
  end if;
  update public.teams
     set weekday = p_weekday,
         start_time = p_start_time,
         end_time = p_end_time,
         season_start = p_season_start,
         season_end = p_season_end
   where id = p_team and owner_id = v_uid;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'not found or not owner';
  end if;
end
$$;

revoke all on function public.update_team_schedule(uuid, smallint, time, time, date, date) from public, anon;
grant execute on function public.update_team_schedule(uuid, smallint, time, time, date, date) to authenticated;

-- Rollback: drop function public.update_team_schedule(uuid, smallint, time, time, date, date);
