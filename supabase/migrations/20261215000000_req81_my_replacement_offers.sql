-- REQ-81: replacement offers meant for the logged-in member. Copied from docs/design/REQ-81.md.
-- Additive: one read-only function, no table, no policy change. Applied by a human.
-- Rollback: drop function public.my_replacement_offers();

create function public.my_replacement_offers()
returns table (
  offer_id uuid, play_date date, charge numeric,
  season text, year smallint, place text, court text,
  start_time time, end_time time,
  players jsonb   -- [{ "name": text, "is_owner": bool, "is_external": bool, "needs_replacement": bool }, ...]
)
language plpgsql security definer set search_path = '' stable as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  -- caller must be a confirmed member with a profile
  if not exists (select 1 from public.profiles p join auth.users u on u.id = p.id
                 where p.id = v_uid and u.email_confirmed_at is not null) then
    return;
  end if;
  return query
    select o.id, o.play_date, o.charge, t.season, t.year, t.place, t.court, t.start_time, t.end_time,
           (select coalesce(jsonb_agg(jsonb_build_object(
                     'name', n.name, 'is_owner', n.is_owner, 'is_external', n.is_external,
                     'needs_replacement', n.needs) order by n.is_owner desc, n.is_external, lower(n.name)), '[]'::jsonb)
            from ( select p.username as name, (tm.role = 'owner') as is_owner, false as is_external,
                          exists (select 1 from public.replacement_offer_players rp
                                  where rp.offer_id = o.id and rp.user_id = tm.user_id) as needs
                   from public.team_members tm join public.profiles p on p.id = tm.user_id
                   where tm.team_id = o.team_id
                   union all
                   select e.name, false, true,
                          exists (select 1 from public.replacement_offer_players rp
                                  where rp.offer_id = o.id and rp.external_id = e.id)
                   from public.team_external_players e where e.team_id = o.team_id ) n) as players
    from public.replacement_offers o
    join public.teams t on t.id = o.team_id
    where t.active
      and o.play_date >= (now() at time zone 'Europe/Bratislava')::date
      and t.owner_id <> v_uid
      and not exists (select 1 from public.team_members m where m.team_id = o.team_id and m.user_id = v_uid)
      and (not exists (select 1 from public.replacement_offer_recipients r where r.offer_id = o.id)
           or exists (select 1 from public.replacement_offer_recipients r
                      where r.offer_id = o.id and r.user_id = v_uid))
    order by o.play_date, t.start_time, t.place, o.created_at;
end $$;
revoke all on function public.my_replacement_offers() from public, anon;
grant execute on function public.my_replacement_offers() to authenticated;
