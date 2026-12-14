-- REQ-106: language setting and owner-only name/language updates. Additive. Applied by a human, never by an agent.
-- Rollback: drop both functions; alter table public.profile_private drop column language;

-- Private to the owner (profile_private is readable only by its own row; no client write policy).
alter table public.profile_private
  add column language text not null default 'en' check (language in ('en','sk'));

create function public.update_my_username(p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_name text := trim(p_name);
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if v_name is null or char_length(v_name) not between 3 and 20 then
    raise exception 'invalid username';
  end if;
  if exists (select 1 from public.profiles
             where lower(username) = lower(v_name) and id <> v_uid) then
    raise exception 'username taken' using errcode = '23505';
  end if;
  update public.profiles set username = v_name where id = v_uid;
  -- the unique index on lower(username) also guards races
end $$;

create function public.update_my_language(p_language text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if p_language is null or p_language not in ('en','sk') then
    raise exception 'invalid language';
  end if;
  update public.profile_private set language = p_language where id = v_uid;
end $$;

revoke all on function public.update_my_username(text) from public, anon;
revoke all on function public.update_my_language(text) from public, anon;
grant execute on function public.update_my_username(text) to authenticated;
grant execute on function public.update_my_language(text) to authenticated;
