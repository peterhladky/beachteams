-- REQ-82: apply for a replacement offer, first come first served. Copied from docs/design/REQ-82.md.
-- Applied by a human. One new table (RLS, own-row select only), one private helper, two write functions,
-- and my_replacement_offers() is replaced (return type gains three columns).
-- Rollback: recreate my_replacement_offers() from 20261215000000, then
--   drop function public.apply_for_replacement_offer(uuid), public.withdraw_replacement_application(uuid),
--                 public.replacement_offer_visible_to(uuid, uuid);
--   drop table public.replacement_offer_applications;

create table public.replacement_offer_applications (
  offer_id uuid not null references public.replacement_offers(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (offer_id, user_id)
);
alter table public.replacement_offer_applications enable row level security;
revoke all on public.replacement_offer_applications from anon;
create policy roa_select_own on public.replacement_offer_applications
  for select to authenticated using (user_id = (select auth.uid()));
-- No insert/update/delete policies: default deny. Writes only through the functions below.

-- Private helper: is this offer meant for this user (REQ-81 rule)? Not callable by clients.
create function public.replacement_offer_visible_to(p_offer uuid, p_uid uuid)
returns boolean
language sql security definer set search_path = '' stable as $$
  select exists (
    select 1
    from public.replacement_offers o
    join public.teams t on t.id = o.team_id
    where o.id = p_offer
      and p_uid is not null
      and exists (select 1 from public.profiles p join auth.users u on u.id = p.id
                  where p.id = p_uid and u.email_confirmed_at is not null)
      and t.active
      and o.play_date >= (now() at time zone 'Europe/Bratislava')::date
      and t.owner_id <> p_uid
      and not exists (select 1 from public.team_members m where m.team_id = o.team_id and m.user_id = p_uid)
      and (not exists (select 1 from public.replacement_offer_recipients r where r.offer_id = o.id)
           or exists (select 1 from public.replacement_offer_recipients r
                      where r.offer_id = o.id and r.user_id = p_uid))
  );
$$;
revoke all on function public.replacement_offer_visible_to(uuid, uuid) from public, anon, authenticated;

create function public.apply_for_replacement_offer(p_offer uuid)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
  v_total int;
  v_taken int;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  -- the row lock serialises simultaneous applicants
  select o.id into v_id from public.replacement_offers o where o.id = p_offer for update;
  if v_id is null or not public.replacement_offer_visible_to(p_offer, v_uid) then
    raise exception 'not allowed';
  end if;
  if exists (select 1 from public.replacement_offer_applications a
             where a.offer_id = p_offer and a.user_id = v_uid) then
    raise exception 'already applied';
  end if;
  select count(*) into v_total from public.replacement_offer_players rp where rp.offer_id = p_offer;
  select count(*) into v_taken from public.replacement_offer_applications a where a.offer_id = p_offer;
  if v_taken >= v_total then return 'full'; end if;
  insert into public.replacement_offer_applications (offer_id, user_id) values (p_offer, v_uid);
  return 'applied';
end $$;
revoke all on function public.apply_for_replacement_offer(uuid) from public, anon;
grant execute on function public.apply_for_replacement_offer(uuid) to authenticated;

create function public.withdraw_replacement_application(p_offer uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_deleted int;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not exists (select 1 from public.replacement_offers o join public.teams t on t.id = o.team_id
                 where o.id = p_offer and t.active
                   and o.play_date >= (now() at time zone 'Europe/Bratislava')::date) then
    raise exception 'not found';
  end if;
  delete from public.replacement_offer_applications a where a.offer_id = p_offer and a.user_id = v_uid;
  get diagnostics v_deleted = row_count;
  if v_deleted = 0 then raise exception 'not found'; end if;
end $$;
revoke all on function public.withdraw_replacement_application(uuid) from public, anon;
grant execute on function public.withdraw_replacement_application(uuid) to authenticated;

-- The list changes shape, so it is dropped and recreated.
drop function public.my_replacement_offers();
create function public.my_replacement_offers()
returns table (
  offer_id uuid, play_date date, charge numeric,
  season text, year smallint, place text, court text,
  start_time time, end_time time,
  players jsonb,   -- [{ "name": text, "is_owner": bool, "is_external": bool, "needs_replacement": bool }, ...]
  places_total int, places_taken int, i_hold_place boolean
)
language plpgsql security definer set search_path = '' stable as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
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
                   from public.team_external_players e where e.team_id = o.team_id ) n) as players,
           (select count(*)::int from public.replacement_offer_players rp where rp.offer_id = o.id) as places_total,
           (select count(*)::int from public.replacement_offer_applications a where a.offer_id = o.id) as places_taken,
           exists (select 1 from public.replacement_offer_applications a
                   where a.offer_id = o.id and a.user_id = v_uid) as i_hold_place
    from public.replacement_offers o
    join public.teams t on t.id = o.team_id
    where t.active
      and o.play_date >= (now() at time zone 'Europe/Bratislava')::date
      and (
        -- a holder keeps seeing the offer, even when it is full
        exists (select 1 from public.replacement_offer_applications a where a.offer_id = o.id and a.user_id = v_uid)
        or (
          t.owner_id <> v_uid
          and not exists (select 1 from public.team_members m where m.team_id = o.team_id and m.user_id = v_uid)
          and (not exists (select 1 from public.replacement_offer_recipients r where r.offer_id = o.id)
               or exists (select 1 from public.replacement_offer_recipients r
                          where r.offer_id = o.id and r.user_id = v_uid))
          and (select count(*) from public.replacement_offer_applications a where a.offer_id = o.id)
              < (select count(*) from public.replacement_offer_players rp where rp.offer_id = o.id)
        )
      )
    order by o.play_date, t.start_time, t.place, o.created_at;
end $$;
revoke all on function public.my_replacement_offers() from public, anon;
grant execute on function public.my_replacement_offers() to authenticated;
