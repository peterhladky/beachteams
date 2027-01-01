-- REQ-87: cancel a replacement offer with an optional note. Copied from docs/design/REQ-87.md.
-- Applied by a human. No new table: two columns on replacement_offers, one on replacement_offer_players,
-- two recreated unique indexes, two new functions and several replaced read/write functions.
-- Clients still have no insert/update/delete policy; the columns change only through cancel_replacement_offer.
--
-- Rollback (cancelled offers are data, so decide about them first):
--   1) delete from public.replacement_offers where cancelled_at is not null;   -- notes are lost
--   2) recreate the replaced functions from 20261214000000, 20261216000000, 20261220000000
--   3) recreate rop_user_key and rop_ext_key without "and not cancelled"
--   4) drop function public.cancel_replacement_offer(uuid, text), public.play_cancellable_offers(uuid, date);
--   5) alter table public.replacement_offers drop column cancelled_at, drop column cancel_note;
--      alter table public.replacement_offer_players drop column cancelled;

alter table public.replacement_offers
  add column cancelled_at timestamptz,
  add column cancel_note text check (cancel_note is null or char_length(cancel_note) between 1 and 200);

alter table public.replacement_offer_players add column cancelled boolean not null default false;

-- A player may be in one ACTIVE offer per play; a cancelled offer frees its players.
drop index public.rop_user_key;
drop index public.rop_ext_key;
create unique index rop_user_key on public.replacement_offer_players (team_id, play_date, user_id)
  where user_id is not null and not cancelled;
create unique index rop_ext_key on public.replacement_offer_players (team_id, play_date, external_id)
  where external_id is not null and not cancelled;

-- Cancel one offer: only its creator or the team owner, not twice, not for a past play.
create function public.cancel_replacement_offer(p_offer uuid, p_note text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_o public.replacement_offers%rowtype;
  v_note text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  -- the row lock serialises double cancels
  select * into v_o from public.replacement_offers where id = p_offer for update;
  if not found or not (v_o.created_by = v_uid or public.is_team_owner(v_o.team_id)) then
    raise exception 'not allowed';   -- same answer for "missing" and "not yours"
  end if;
  if v_o.cancelled_at is not null then raise exception 'already cancelled'; end if;
  if v_o.play_date < (now() at time zone 'Europe/Bratislava')::date then raise exception 'play is in the past'; end if;
  v_note := nullif(btrim(coalesce(p_note, '')), '');
  if v_note is not null and char_length(v_note) > 200 then raise exception 'note too long'; end if;
  update public.replacement_offers set cancelled_at = now(), cancel_note = v_note where id = p_offer;
  update public.replacement_offer_players set cancelled = true where offer_id = p_offer;
end $$;
revoke all on function public.cancel_replacement_offer(uuid, text) from public, anon;
grant execute on function public.cancel_replacement_offer(uuid, text) to authenticated;

-- Offers of one play that I may cancel (creator or team owner, not cancelled, play today or later).
create function public.play_cancellable_offers(p_team uuid, p_play_date date)
returns table (offer_id uuid, player_names text)
language plpgsql security definer set search_path = '' stable as $$
begin
  if (select auth.uid()) is null then raise exception 'not authenticated'; end if;
  if p_team is null or p_play_date is null then return; end if;
  if p_play_date < (now() at time zone 'Europe/Bratislava')::date then return; end if;
  return query
    select o.id,
           (select string_agg(n.name, ', ' order by lower(n.name)) from (
              select p.username as name from public.replacement_offer_players rp
                join public.profiles p on p.id = rp.user_id where rp.offer_id = o.id
              union all
              select e.name from public.replacement_offer_players rp
                join public.team_external_players e on e.id = rp.external_id where rp.offer_id = o.id) n)
    from public.replacement_offers o
    where o.team_id = p_team and o.play_date = p_play_date and o.cancelled_at is null
      and (o.created_by = (select auth.uid()) or public.is_team_owner(p_team))
    order by o.created_at;
end $$;
revoke all on function public.play_cancellable_offers(uuid, date) from public, anon;
grant execute on function public.play_cancellable_offers(uuid, date) to authenticated;

-- REQ-80: players of a cancelled offer are no longer "already in an offer" (AC-8).
create or replace function public.replacement_offer_players(p_team uuid, p_play_date date)
returns table (user_id uuid, external_id uuid, name text, is_owner boolean, is_me boolean, in_offer boolean)
language plpgsql security definer set search_path = '' stable as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  -- non-members get an empty result, so the existence of a team is not revealed
  if not public.is_team_member(p_team) then return; end if;
  return query
    select n.user_id, n.external_id, n.name, n.is_owner, n.is_me,
           exists (
             select 1 from public.replacement_offer_players rp
             where rp.team_id = p_team and rp.play_date = p_play_date
               and rp.cancelled = false
               and ((n.user_id is not null and rp.user_id = n.user_id)
                    or (n.external_id is not null and rp.external_id = n.external_id))
           ) as in_offer
    from (
      select tm.user_id, null::uuid as external_id, p.username as name,
             (tm.role = 'owner') as is_owner, (tm.user_id = v_uid) as is_me, false as is_external
      from public.team_members tm
      join public.profiles p on p.id = tm.user_id
      where tm.team_id = p_team
      union all
      select null::uuid, e.id, e.name, false, false, true
      from public.team_external_players e
      where e.team_id = p_team
    ) n
    order by n.is_owner desc, n.is_external, lower(n.name);
end $$;
revoke all on function public.replacement_offer_players(uuid, date) from public, anon;
grant execute on function public.replacement_offer_players(uuid, date) to authenticated;

-- REQ-82: nobody can apply for a cancelled offer.
create or replace function public.replacement_offer_visible_to(p_offer uuid, p_uid uuid)
returns boolean
language sql security definer set search_path = '' stable as $$
  select exists (
    select 1
    from public.replacement_offers o
    join public.teams t on t.id = o.team_id
    where o.id = p_offer
      and o.cancelled_at is null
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

-- REQ-82: a cancelled offer is read-only for holders (no taking back the application).
create or replace function public.withdraw_replacement_application(p_offer uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_deleted int;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not exists (select 1 from public.replacement_offers o join public.teams t on t.id = o.team_id
                 where o.id = p_offer and t.active and o.cancelled_at is null
                   and o.play_date >= (now() at time zone 'Europe/Bratislava')::date) then
    raise exception 'not found';
  end if;
  delete from public.replacement_offer_applications a where a.offer_id = p_offer and a.user_id = v_uid;
  get diagnostics v_deleted = row_count;
  if v_deleted = 0 then raise exception 'not found'; end if;
end $$;
revoke all on function public.withdraw_replacement_application(uuid) from public, anon;
grant execute on function public.withdraw_replacement_application(uuid) to authenticated;

-- REQ-83: a cancelled place is not a place (AC-7).
create or replace function public.holds_replacement_place(p_team uuid, p_play_date date)
returns boolean
language sql security definer set search_path = '' stable as $$
  select exists (
    select 1
    from public.replacement_offers o
    join public.replacement_offer_applications a on a.offer_id = o.id
    join public.teams t on t.id = o.team_id
    where o.team_id = p_team
      and o.play_date = p_play_date
      and o.cancelled_at is null
      and a.user_id = (select auth.uid())
      and t.active
  );
$$;
revoke all on function public.holds_replacement_place(uuid, date) from public, anon, authenticated;

create or replace function public.play_replacements(p_team uuid, p_play_date date)
returns table (name text)
language plpgsql security definer set search_path = '' stable as $$
begin
  if (select auth.uid()) is null then raise exception 'not authenticated'; end if;
  if p_team is null or p_play_date is null then return; end if;
  if not (public.is_team_member(p_team) or public.holds_replacement_place(p_team, p_play_date)) then return; end if;
  return query
    select r.name from (
      select p.username as name, a.user_id, min(a.created_at) as first_at
      from public.replacement_offers o
      join public.replacement_offer_applications a on a.offer_id = o.id
      join public.profiles p on p.id = a.user_id
      where o.team_id = p_team and o.play_date = p_play_date and o.cancelled_at is null
      group by a.user_id, p.username
    ) r
    order by r.first_at, lower(r.name);
end $$;
revoke all on function public.play_replacements(uuid, date) from public, anon;
grant execute on function public.play_replacements(uuid, date) to authenticated;

-- Play calendar: a cancelled offer no longer brings the play to the holder's calendar (AC-7).
drop function if exists public.my_plays(int, int);
create function public.my_plays(p_year int, p_month int)
returns table (play_date date, team_id uuid, place text, court text, start_time time, end_time time,
               as_replacement boolean)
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
    select x.play_date, x.team_id, x.place, x.court, x.start_time, x.end_time, x.as_replacement
    from (
      select d::date as play_date, t.id as team_id, t.place, t.court, t.start_time, t.end_time,
             false as as_replacement
      from public.teams t
      join public.team_members tm on tm.team_id = t.id and tm.user_id = v_uid
      cross join lateral generate_series(
        greatest(v_first, t.season_start)::timestamp,
        least(v_last, t.season_end)::timestamp,
        interval '1 day'
      ) d
      where t.active
        and extract(isodow from d)::int = t.weekday   -- 1 = Monday, as in teams.weekday
      union   -- also removes duplicates when several offers of one play are mine
      select o.play_date, t.id, t.place, t.court, t.start_time, t.end_time, true
      from public.replacement_offers o
      join public.replacement_offer_applications a on a.offer_id = o.id and a.user_id = v_uid
      join public.teams t on t.id = o.team_id
      where t.active
        and o.cancelled_at is null
        and o.play_date between v_first and v_last
        and not public.is_team_member(t.id)   -- a member already has the play above
    ) x
    order by 1, 5, 3;
end $$;
revoke all on function public.my_plays(int, int) from public, anon;
grant execute on function public.my_plays(int, int) to authenticated;

-- My replacements: the return type gains cancelled and cancel_note, so the function is dropped and recreated.
-- A cancelled offer is returned only to a member who holds a place in it; its note only to that member.
drop function public.my_replacement_offers();
create function public.my_replacement_offers()
returns table (
  offer_id uuid, play_date date, charge numeric,
  season text, year smallint, place text, court text,
  start_time time, end_time time,
  players jsonb,   -- [{ "name": text, "is_owner": bool, "is_external": bool, "needs_replacement": bool }, ...]
  places_total int, places_taken int, i_hold_place boolean,
  cancelled boolean, cancel_note text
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
                   where a.offer_id = o.id and a.user_id = v_uid) as i_hold_place,
           (o.cancelled_at is not null) as cancelled,
           -- the note goes only to a holder of a place in the cancelled offer
           case when o.cancelled_at is not null
                     and exists (select 1 from public.replacement_offer_applications a
                                 where a.offer_id = o.id and a.user_id = v_uid)
                then o.cancel_note else null end as cancel_note
    from public.replacement_offers o
    join public.teams t on t.id = o.team_id
    where t.active
      and o.play_date >= (now() at time zone 'Europe/Bratislava')::date
      and (
        -- a holder keeps seeing the offer, even when it is full or cancelled
        exists (select 1 from public.replacement_offer_applications a where a.offer_id = o.id and a.user_id = v_uid)
        or (
          o.cancelled_at is null
          and t.owner_id <> v_uid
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
