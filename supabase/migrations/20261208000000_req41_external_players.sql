-- REQ-41: external players (no account) added by e-mail or WhatsApp when creating a team.
-- Additive: 2 tables, 1 helper function, 1 new create_team overload. Applied by a human.
-- The 11- and 12-argument create_team versions stay untouched (older installed apps keep working).

create table public.team_external_players (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  name text not null check (char_length(name) between 3 and 20),
  created_at timestamptz not null default now()
);
create unique index team_external_players_name_key on public.team_external_players (team_id, lower(name));

-- Contact: readable by the team owner only; one row per external player, same lifetime.
create table public.team_external_contacts (
  external_id uuid primary key references public.team_external_players(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  kind text not null check (kind in ('email', 'whatsapp')),
  value text not null check (
    (kind = 'email' and char_length(value) <= 254 and value ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
    or (kind = 'whatsapp' and value ~ '^\+[0-9]{8,15}$')
  ),
  created_at timestamptz not null default now()
);
create unique index team_external_contacts_value_key on public.team_external_contacts (team_id, kind, lower(value));

create function public.is_team_owner(team uuid) returns boolean
language sql security definer set search_path = '' stable as $$
  select exists (select 1 from public.teams where id = team and owner_id = (select auth.uid()));
$$;
revoke all on function public.is_team_owner(uuid) from public, anon;
grant execute on function public.is_team_owner(uuid) to authenticated;

alter table public.team_external_players enable row level security;
alter table public.team_external_contacts enable row level security;
revoke all on public.team_external_players, public.team_external_contacts from anon;

create policy team_external_players_select_members on public.team_external_players
  for select to authenticated using (public.is_team_member(team_id));
create policy team_external_contacts_select_owner on public.team_external_contacts
  for select to authenticated using (public.is_team_owner(team_id));
-- No insert/update/delete policies: default deny for clients. The only write path is create_team.

create function public.create_team(
  p_season text, p_year smallint, p_place text, p_court text, p_weekday smallint,
  p_start_time time, p_end_time time, p_season_start date, p_season_end date,
  p_total_charge numeric, p_charge_per_person numeric, p_member_ids uuid[], p_external jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_uid uuid := (select auth.uid());
  v_ids uuid[];
  v_el jsonb;
  v_name text;
  v_kind text;
  v_contact text;
  v_match uuid;
  v_ext uuid;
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
  -- external players: null or a JSON array of at most 50 elements (technical safeguard)
  if p_external is not null and (jsonb_typeof(p_external) <> 'array' or jsonb_array_length(p_external) > 50) then
    raise exception 'invalid external players';
  end if;

  insert into public.teams (owner_id, season, year, place, court, weekday, start_time, end_time,
                            season_start, season_end, total_charge, charge_per_person)
    values (v_uid, p_season, p_year, trim(p_place), trim(p_court), p_weekday, p_start_time, p_end_time,
            p_season_start, p_season_end, p_total_charge, p_charge_per_person)
    returning id into v_id;
  insert into public.team_members (team_id, user_id, role) values (v_id, v_uid, 'owner');
  insert into public.team_members (team_id, user_id, role)
    select v_id, m, 'player' from unnest(v_ids) as m;

  for v_el in select e from jsonb_array_elements(coalesce(p_external, '[]'::jsonb)) as e loop
    if jsonb_typeof(v_el) <> 'object'
       or jsonb_typeof(v_el -> 'name') is distinct from 'string'
       or jsonb_typeof(v_el -> 'kind') is distinct from 'string'
       or jsonb_typeof(v_el -> 'contact') is distinct from 'string' then
      raise exception 'invalid external players';
    end if;
    v_name := trim(v_el ->> 'name');
    v_kind := v_el ->> 'kind';
    if v_kind not in ('email', 'whatsapp') then raise exception 'invalid external players'; end if;
    if v_kind = 'email' then
      v_contact := lower(trim(v_el ->> 'contact'));
    else
      v_contact := replace(trim(v_el ->> 'contact'), ' ', '');
    end if;

    v_match := null;
    if v_kind = 'email' then
      select p.id into v_match
        from auth.users u join public.profiles p on p.id = u.id
        where u.email_confirmed_at is not null and lower(u.email) = v_contact
        limit 1;
    end if;

    if v_match is not null then
      -- a registered member: becomes a regular player, nothing is stored; the owner is already in the team
      if v_match <> v_uid then
        insert into public.team_members (team_id, user_id, role) values (v_id, v_match, 'player')
          on conflict do nothing;
      end if;
    else
      insert into public.team_external_players (team_id, name) values (v_id, v_name) returning id into v_ext;
      insert into public.team_external_contacts (external_id, team_id, kind, value)
        values (v_ext, v_id, v_kind, v_contact);
    end if;
  end loop;
  return v_id;
end $$;

revoke all on function public.create_team(text, smallint, text, text, smallint, time, time, date, date, numeric, numeric, uuid[], jsonb) from public, anon;
grant execute on function public.create_team(text, smallint, text, text, smallint, time, time, date, date, numeric, numeric, uuid[], jsonb) to authenticated;
