-- REQ-39: usernames of one team's players, only for members of that team.
create function public.team_players(p_team uuid)
returns table (username text, role text)
language plpgsql security definer set search_path = '' stable as $$
begin
  if (select auth.uid()) is null then raise exception 'not authenticated'; end if;
  -- non-members get an empty result, so the existence of a team is not revealed
  if not public.is_team_member(p_team) then return; end if;
  return query
    select p.username, tm.role
    from public.team_members tm
    join public.profiles p on p.id = tm.user_id
    where tm.team_id = p_team
    order by (tm.role = 'owner') desc, lower(p.username);
end $$;
revoke all on function public.team_players(uuid) from public, anon;
grant execute on function public.team_players(uuid) to authenticated;
