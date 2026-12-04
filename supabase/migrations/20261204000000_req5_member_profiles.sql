-- REQ-5: member profiles for registration. Additive. Applied by a human, never by an agent.

-- Visible to logged-in members: only the display name
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null check (char_length(username) between 3 and 20),
  created_at timestamptz not null default now()
);
create unique index profiles_username_lower_key on public.profiles (lower(username));

-- Private to the owner: phone and consent time (e-mail stays in auth.users)
create table public.profile_private (
  id uuid primary key references auth.users(id) on delete cascade,
  phone text not null check (phone ~ '^\+?[0-9]{7,15}$'),
  consent_at timestamptz not null
);

alter table public.profiles enable row level security;
alter table public.profile_private enable row level security;

create policy profiles_select_authenticated on public.profiles
  for select to authenticated using (true);
create policy profile_private_select_own on public.profile_private
  for select to authenticated using (id = (select auth.uid()));
-- No insert/update/delete policies: default deny for clients. Rows are written only by the trigger.
revoke all on public.profiles, public.profile_private from anon;

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(new.raw_user_meta_data->>'consent','') <> 'true' then
    raise exception 'consent required';
  end if;
  insert into public.profiles (id, username) values (new.id, new.raw_user_meta_data->>'username');
  insert into public.profile_private (id, phone, consent_at)
    values (new.id, new.raw_user_meta_data->>'phone', now());
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.username_available(name text) returns boolean
language sql security definer set search_path = '' stable as $$
  select not exists (select 1 from public.profiles where lower(username) = lower(trim(name)));
$$;
revoke all on function public.username_available(text) from public;
grant execute on function public.username_available(text) to anon, authenticated;
