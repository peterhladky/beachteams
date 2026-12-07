-- REQ-46: the owner of an existing team adds app users as members.
-- Additive: two new functions, no table, column or policy change. Applied by a human after review.
-- teams / team_members keep Row Level Security with select-for-members policies only; there is still no
-- insert/update/delete policy for clients. Members can only be added through add_team_members, which
-- requires the caller to own the team (owner read from auth.uid(), role fixed to 'player').
-- The same generic error is raised for "not the owner" and "no such team".

-- 1) Search for one team: username only, confirmed e-mail only, never the owner or a current member, max 10.
create function public.search_team_candidates(p_team uuid, p_query text, p_exclude uuid[] default '{}')
returns table (id uuid, username text)
language plpgsql security definer set search_path = '' stable as $$
declare
  v_uid uuid := (select auth.uid());
  v_q text := trim(coalesce(p_query, ''));
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not public.is_team_owner(p_team) then raise exception 'not found or not owner'; end if;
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
      and not exists (select 1 from public.team_members m where m.team_id = p_team and m.user_id = p.id)
      and p.username ilike '%' || v_q || '%' escape '\'
    order by lower(p.username)
    limit 10;
end $$;

revoke all on function public.search_team_candidates(uuid, text, uuid[]) from public, anon;
grant execute on function public.search_team_candidates(uuid, text, uuid[]) to authenticated;

-- 2) Add the chosen people as players. Existing rows are never changed (no role change, no downgrade of the owner).
create function public.add_team_members(p_team uuid, p_member_ids uuid[])
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_ids uuid[];
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not public.is_team_owner(p_team) then raise exception 'not found or not owner'; end if;
  -- distinct, no nulls, never the owner
  select coalesce(array_agg(distinct m), '{}') into v_ids
    from unnest(coalesce(p_member_ids, '{}')) as m where m is not null and m <> v_uid;
  if cardinality(v_ids) = 0 then raise exception 'no members'; end if;
  if cardinality(v_ids) > 50 then raise exception 'too many members'; end if;
  -- every id must be a confirmed member with a profile
  if (select count(*) from public.profiles p join auth.users u on u.id = p.id
      where p.id = any (v_ids) and u.email_confirmed_at is not null) <> cardinality(v_ids) then
    raise exception 'unknown member';
  end if;
  insert into public.team_members (team_id, user_id, role)
    select p_team, m, 'player' from unnest(v_ids) as m
    on conflict (team_id, user_id) do nothing;
end $$;

revoke all on function public.add_team_members(uuid, uuid[]) from public, anon;
grant execute on function public.add_team_members(uuid, uuid[]) to authenticated;

-- Rollback: drop function public.add_team_members(uuid, uuid[]);
--           drop function public.search_team_candidates(uuid, text, uuid[]);
