-- REQ-83: display names of members who hold a place in a replacement offer for one play.
-- Additive: one function, no table or policy change. Only owner and members of the team get rows.
create function public.play_replacements(p_team uuid, p_play_date date)
returns table (name text)
language plpgsql security definer set search_path = '' stable as $$
begin
  if (select auth.uid()) is null then raise exception 'not authenticated'; end if;
  if p_team is null or p_play_date is null then return; end if;
  if not public.is_team_member(p_team) then return; end if;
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

-- Rollback: drop function public.play_replacements(uuid, date);
