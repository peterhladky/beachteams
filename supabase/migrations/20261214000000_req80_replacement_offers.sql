-- REQ-80: create and save a replacement offer. Copied from the approved design note docs/design/REQ-80.md.
-- Additive: 3 tables (RLS, select for creator and team owner only), 3 functions. Applied by a human.
-- The only write path is create_replacement_offer (no insert/update/delete policies: default deny).

create table public.replacement_offers (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  play_date date not null,
  created_by uuid not null references auth.users(id) on delete cascade,
  charge numeric(5,2) check (charge is null or (charge > 0 and charge <= 100)),  -- null = no charge
  created_at timestamptz not null default now(),
  unique (id, team_id, play_date)
);
create index replacement_offers_team_idx on public.replacement_offers (team_id, play_date);

-- players to replace
create table public.replacement_offer_players (
  offer_id uuid not null,
  team_id uuid not null,
  play_date date not null,
  user_id uuid references auth.users(id) on delete cascade,
  external_id uuid references public.team_external_players(id) on delete cascade,
  foreign key (offer_id, team_id, play_date)
    references public.replacement_offers (id, team_id, play_date) on delete cascade,
  check ((user_id is null) <> (external_id is null))
);
create index replacement_offer_players_offer_idx on public.replacement_offer_players (offer_id);
-- the database rejects a second offer for the same player and play
create unique index rop_user_key on public.replacement_offer_players (team_id, play_date, user_id)
  where user_id is not null;
create unique index rop_ext_key on public.replacement_offer_players (team_id, play_date, external_id)
  where external_id is not null;

-- chosen recipients; no rows = meant for every player
create table public.replacement_offer_recipients (
  offer_id uuid not null references public.replacement_offers(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (offer_id, user_id)
);

alter table public.replacement_offers enable row level security;
alter table public.replacement_offer_players enable row level security;
alter table public.replacement_offer_recipients enable row level security;
revoke all on public.replacement_offers, public.replacement_offer_players,
  public.replacement_offer_recipients from anon;

-- Helper avoids recursive RLS: true when the logged-in user created the offer or owns its team
create function public.can_read_replacement_offer(p_offer uuid) returns boolean
language sql security definer set search_path = '' stable as $$
  select exists (
    select 1 from public.replacement_offers o
    where o.id = p_offer
      and (o.created_by = (select auth.uid()) or public.is_team_owner(o.team_id))
  );
$$;
revoke all on function public.can_read_replacement_offer(uuid) from public, anon;
grant execute on function public.can_read_replacement_offer(uuid) to authenticated;

create policy ro_select on public.replacement_offers for select to authenticated
  using (created_by = (select auth.uid()) or public.is_team_owner(team_id));
create policy rop_select on public.replacement_offer_players for select to authenticated
  using (public.can_read_replacement_offer(offer_id));
create policy ror_select on public.replacement_offer_recipients for select to authenticated
  using (public.can_read_replacement_offer(offer_id));
-- No insert/update/delete policies: default deny for clients.

-- All players of one team for one play date, with a flag "already in an offer". Names only, no contact data.
create function public.replacement_offer_players(p_team uuid, p_play_date date)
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

-- Registered users that can be contacted: confirmed profiles, not players of the team. Username only, max 50.
create function public.replacement_candidates(p_team uuid)
returns table (id uuid, username text)
language plpgsql security definer set search_path = '' stable as $$
begin
  if (select auth.uid()) is null then raise exception 'not authenticated'; end if;
  if not public.is_team_member(p_team) then return; end if;
  return query
    select p.id, p.username
    from public.profiles p
    join auth.users u on u.id = p.id
    where u.email_confirmed_at is not null
      and not exists (select 1 from public.team_members m where m.team_id = p_team and m.user_id = p.id)
    order by lower(p.username)
    limit 50;
end $$;
revoke all on function public.replacement_candidates(uuid) from public, anon;
grant execute on function public.replacement_candidates(uuid) to authenticated;

-- The only write path. All rules are checked here, in one transaction.
create function public.create_replacement_offer(
  p_team uuid, p_play_date date, p_user_ids uuid[], p_external_ids uuid[], p_charge numeric, p_recipient_ids uuid[]
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_users uuid[];
  v_externals uuid[];
  v_recipients uuid[];
  v_charge numeric;
  v_team public.teams%rowtype;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if p_team is null or p_play_date is null then raise exception 'invalid offer'; end if;

  -- 1) owner or member of an active team
  if not public.is_team_member(p_team) then raise exception 'not allowed'; end if;
  select * into v_team from public.teams t where t.id = p_team;
  if not found or not v_team.active then raise exception 'not allowed'; end if;

  -- 2) today or later (Slovakia) and a real play day of the team
  if p_play_date < (now() at time zone 'Europe/Bratislava')::date then raise exception 'play is in the past'; end if;
  if extract(isodow from p_play_date)::int <> v_team.weekday
     or p_play_date < v_team.season_start or p_play_date > v_team.season_end then
    raise exception 'not a play day';
  end if;

  -- 3) players to replace: de-duplicated, 1..50, all belong to the team
  select coalesce(array_agg(distinct x), '{}') into v_users from unnest(coalesce(p_user_ids, '{}')) x;
  select coalesce(array_agg(distinct x), '{}') into v_externals from unnest(coalesce(p_external_ids, '{}')) x;
  if coalesce(cardinality(v_users), 0) + coalesce(cardinality(v_externals), 0) not between 1 and 50 then
    raise exception 'invalid players';
  end if;
  if (select count(*) from public.team_members m where m.team_id = p_team and m.user_id = any (v_users))
       <> cardinality(v_users) then
    raise exception 'invalid players';
  end if;
  if (select count(*) from public.team_external_players e where e.team_id = p_team and e.id = any (v_externals))
       <> cardinality(v_externals) then
    raise exception 'invalid players';
  end if;

  -- 4) charge: null, or 0..100 with at most 2 decimals; 0 is stored as null
  v_charge := p_charge;
  if v_charge is not null then
    if v_charge < 0 or v_charge > 100 or v_charge <> round(v_charge, 2) then raise exception 'invalid charge'; end if;
    if v_charge = 0 then v_charge := null; end if;
  end if;

  -- 5) recipients: de-duplicated, at most 50, confirmed profiles, not players of the team
  select coalesce(array_agg(distinct x), '{}') into v_recipients from unnest(coalesce(p_recipient_ids, '{}')) x;
  if cardinality(v_recipients) > 50 then raise exception 'invalid recipients'; end if;
  if (select count(*) from public.profiles p join auth.users u on u.id = p.id
        where p.id = any (v_recipients) and u.email_confirmed_at is not null
          and not exists (select 1 from public.team_members m where m.team_id = p_team and m.user_id = p.id))
       <> cardinality(v_recipients) then
    raise exception 'invalid recipients';
  end if;

  -- 6) save; a second offer for the same player and play fails on the unique index (23505) and rolls back
  insert into public.replacement_offers (team_id, play_date, created_by, charge)
    values (p_team, p_play_date, v_uid, v_charge)
    returning id into v_id;
  insert into public.replacement_offer_players (offer_id, team_id, play_date, user_id)
    select v_id, p_team, p_play_date, u from unnest(v_users) u;
  insert into public.replacement_offer_players (offer_id, team_id, play_date, external_id)
    select v_id, p_team, p_play_date, e from unnest(v_externals) e;
  insert into public.replacement_offer_recipients (offer_id, user_id)
    select v_id, r from unnest(v_recipients) r;
  return v_id;
end $$;
revoke all on function public.create_replacement_offer(uuid, date, uuid[], uuid[], numeric, uuid[]) from public, anon;
grant execute on function public.create_replacement_offer(uuid, date, uuid[], uuid[], numeric, uuid[]) to authenticated;
