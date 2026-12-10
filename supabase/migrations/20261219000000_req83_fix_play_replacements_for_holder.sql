-- REQ-83 fix: someone who holds a replacement place for a play sees the replacement list of that play
-- (including themselves with (R)), even when they are not in that team.
-- Additive: one function is replaced with the same signature and return type, no table or policy change.
-- Applied by a human. Rollback: recreate the function from 20261217000000_req83_play_replacements.sql.
create or replace function public.play_replacements(p_team uuid, p_play_date date)
returns table (name text)
language plpgsql security definer set search_path = '' stable as $$
begin
  if (select auth.uid()) is null then raise exception 'not authenticated'; end if;
  if p_team is null or p_play_date is null then return; end if;
  -- team members, or someone holding a place in a replacement offer for this very play
  if not (public.is_team_member(p_team) or exists (
    select 1
    from public.replacement_offers o
    join public.replacement_offer_applications a on a.offer_id = o.id
    where o.team_id = p_team and o.play_date = p_play_date and a.user_id = (select auth.uid())
  )) then return; end if;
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
