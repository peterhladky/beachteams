-- REQ-1: plays (non-personal data), read-only for the app.
create table public.plays (
  id uuid primary key default gen_random_uuid(),
  starts_at timestamptz not null,
  length_minutes integer not null check (length_minutes > 0),
  venue text not null check (char_length(venue) between 1 and 200),
  court integer not null check (court > 0),
  created_at timestamptz not null default now()
);
create index plays_starts_at_idx on public.plays (starts_at);

alter table public.plays enable row level security;

create policy "plays are readable by everyone with the app"
  on public.plays for select
  to anon, authenticated
  using (true);

-- No insert/update/delete policies: default deny. Belt and braces:
revoke insert, update, delete, truncate on public.plays from anon, authenticated;
