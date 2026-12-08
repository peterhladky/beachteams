-- REQ-47: the owner of a team removes members (app users and external players) and adds people in one Save.
-- Additive: two new functions, no table, column or policy change. Applied by a human after review.
-- team_members / team_external_players keep select-only RLS policies; there is still no client
-- insert/update/delete policy. All changes go through update_team_members, which requires the caller
-- to own the team. The same generic error is raised for "not the owner" and "no such team".

-- 1) Roster of a team I own: ids, kind, display name and owner flag. No e-mail, no contact data.
create function public.team_roster(p_team uuid)
returns table (id uuid, kind text, name text, is_owner boolean)
language plpgsql security definer set search_path = '' stable as $$
begin
  if (select auth.uid()) is null then raise exception 'not authenticated'; end if;
  if not public.is_team_owner(p_team) then raise exception 'not found or not owner'; end if;
  return query
    select r.id, r.kind, r.name, r.is_owner
    from (
      select tm.user_id as id, 'user'::text as kind, p.username as name, (tm.role = 'owner') as is_owner
        from public.team_members tm
        join public.profiles p on p.id = tm.user_id
        where tm.team_id = p_team
      union all
      select e.id, 'external'::text, e.name, false
        from public.team_external_players e
        where e.team_id = p_team
    ) r
    order by r.is_owner desc, lower(r.name);
end $$;

revoke all on function public.team_roster(uuid) from public, anon;
grant execute on function public.team_roster(uuid) to authenticated;

-- 2) Remove and add members in one transaction. The owner can never be removed.
create function public.update_team_members(
  p_team uuid, p_add uuid[], p_remove_users uuid[], p_remove_external uuid[])
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_add uuid[];
  v_rem_u uuid[];
  v_rem_e uuid[];
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not public.is_team_owner(p_team) then raise exception 'not found or not owner'; end if;
  select coalesce(array_agg(distinct x), '{}') into v_add
    from unnest(coalesce(p_add, '{}')) x where x is not null and x <> v_uid;
  select coalesce(array_agg(distinct x), '{}') into v_rem_u
    from unnest(coalesce(p_remove_users, '{}')) x where x is not null;
  select coalesce(array_agg(distinct x), '{}') into v_rem_e
    from unnest(coalesce(p_remove_external, '{}')) x where x is not null;
  if cardinality(v_add) + cardinality(v_rem_u) + cardinality(v_rem_e) = 0 then
    raise exception 'nothing to do';
  end if;
  if cardinality(v_add) > 50 or cardinality(v_rem_u) > 50 or cardinality(v_rem_e) > 50 then
    raise exception 'too many';
  end if;
  -- the owner can never be removed (by id or by role)
  if v_uid = any (v_rem_u)
     or exists (select 1 from public.team_members
                where team_id = p_team and role = 'owner' and user_id = any (v_rem_u)) then
    raise exception 'owner cannot be removed';
  end if;
  if v_add && v_rem_u then raise exception 'conflict'; end if;
  -- additions: same checks as add_team_members (confirmed accounts with a profile only)
  if (select count(*) from public.profiles p join auth.users u on u.id = p.id
      where p.id = any (v_add) and u.email_confirmed_at is not null) <> cardinality(v_add) then
    raise exception 'unknown member';
  end if;
  -- every delete is scoped to this team; unknown ids are ignored (a retry is harmless)
  delete from public.team_members
    where team_id = p_team and role <> 'owner' and user_id = any (v_rem_u);
  delete from public.team_external_players
    where team_id = p_team and id = any (v_rem_e);  -- contact rows go through on delete cascade
  insert into public.team_members (team_id, user_id, role)
    select p_team, m, 'player' from unnest(v_add) as m
    on conflict (team_id, user_id) do nothing;
end $$;

revoke all on function public.update_team_members(uuid, uuid[], uuid[], uuid[]) from public, anon;
grant execute on function public.update_team_members(uuid, uuid[], uuid[], uuid[]) to authenticated;

-- Rollback: drop function public.update_team_members(uuid, uuid[], uuid[], uuid[]);
--           drop function public.team_roster(uuid);
