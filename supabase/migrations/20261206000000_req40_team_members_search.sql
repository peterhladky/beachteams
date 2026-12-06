-- REQ-40: add app users as members when creating a team.
-- Additive: two new functions, no new table, no policy change. Applied by a human.
-- teams / team_members keep Row Level Security with select-for-members policies only (REQ-33);
-- there is still no insert/update/delete policy for clients. Members can only be written by create_team.

-- 1) Search: username only, confirmed e-mail only, never the caller, at most 10 rows.
create function public.search_members(p_query text, p_exclude uuid[] default '{}')
returns table (id uuid, username text)
language plpgsql security definer set search_path = '' stable as $$
declare
  v_uid uuid := (select auth.uid());
  v_q text := trim(coalesce(p_query, ''));
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if char_length(v_q) < 2 then return; end if;
  -- escape LIKE wildcards so "_" and "%" are literal characters
  v_q := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');
  return query
    select p.id, p.username
    from public.profiles p
    join auth.users u on u.id = p.id
    where u.email_confirmed_at is not null
      and p.id <> v_uid
      and not (p.id = any (coalesce(p_exclude, '{}')))
      and p.username ilike '%' || v_q || '%' escape '\'
    order by lower(p.username)
    limit 10;
end $$;

revoke all on function public.search_members(text, uuid[]) from public, anon;
grant execute on function public.search_members(text, uuid[]) to authenticated;

-- 2) create_team with members. New 12-argument function; the old 11-argument one is left untouched.
create function public.create_team(
  p_season text, p_year smallint, p_place text, p_court text, p_weekday smallint,
  p_start_time time, p_end_time time, p_season_start date, p_season_end date,
  p_total_charge numeric, p_charge_per_person numeric, p_member_ids uuid[]
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_uid uuid := (select auth.uid());
  v_ids uuid[];
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  -- distinct, no nulls, never the owner
  select coalesce(array_agg(distinct m), '{}') into v_ids
    from unnest(coalesce(p_member_ids, '{}')) as m where m is not null and m <> v_uid;
  if cardinality(v_ids) > 50 then raise exception 'too many members'; end if;
  -- every id must be a confirmed member with a profile
  if (select count(*) from public.profiles p join auth.users u on u.id = p.id
      where p.id = any (v_ids) and u.email_confirmed_at is not null) <> cardinality(v_ids) then
    raise exception 'unknown member';
  end if;
  insert into public.teams (owner_id, season, year, place, court, weekday, start_time, end_time,
                            season_start, season_end, total_charge, charge_per_person)
    values (v_uid, p_season, p_year, trim(p_place), trim(p_court), p_weekday, p_start_time, p_end_time,
            p_season_start, p_season_end, p_total_charge, p_charge_per_person)
    returning id into v_id;
  insert into public.team_members (team_id, user_id, role) values (v_id, v_uid, 'owner');
  insert into public.team_members (team_id, user_id, role)
    select v_id, m, 'player' from unnest(v_ids) as m;
  return v_id;
end $$;

revoke all on function public.create_team(text, smallint, text, text, smallint, time, time, date, date, numeric, numeric, uuid[]) from public, anon;
grant execute on function public.create_team(text, smallint, text, text, smallint, time, time, date, date, numeric, numeric, uuid[]) to authenticated;
