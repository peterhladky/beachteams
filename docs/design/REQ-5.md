# Design: REQ-5 Let a new member register an account

Status: draft   Risk: high   Requirement: #5

## 1. Context and goal
A new member registers with username, e-mail, phone, password and a consent tick, then must confirm the e-mail before logging in (AC-1 to AC-8). Registration data must be private to its owner; only the username is visible to other logged-in members. Logging in, the "log in first" gate and password-manager support are out of scope (follow-ups B and C).

## 2. Options considered
| Option | Pros | Cons |
|---|---|---|
| A (chosen) | Supabase Auth `signUp` (hashing, confirmation mail built in). Username, phone, consent go as sign-up metadata and a database trigger copies them into two tables. No server code, no new package. Consent time is set by the database, not the client. | Needs one SQL migration and two dashboard settings (human). Taken e-mail is detected from the Auth response, not from our own table. |
| B | App calls `signUp`, then inserts into the profile tables itself | Simple to read | The account does not exist/has no session until the e-mail is confirmed, so the insert would be blocked by RLS (or would need open insert policies). Client could forge consent time. Rejected. |

## 3. Decision
Option A. The form validates locally (AC-2, 3, 4, 7), pre-checks the username with a small RPC (AC-5), then calls `supabase.auth.signUp`. A trigger on `auth.users` creates the member rows atomically with the account and refuses sign-up without consent.

Taken e-mail (AC-6): with "Confirm e-mail" enabled, Supabase does not return an error for an existing e-mail; it returns a user whose `identities` array is empty. The service treats `identities.length === 0` as "e-mail already registered". The owner accepted that this reveals registered e-mails in a closed group.

## 4. App changes
- Route: `app/src/app/register.tsx` (thin, renders `RegistrationForm`), outside `(tabs)`. Add `<Stack.Screen name="register" />` in `app/src/app/_layout.tsx`. No entry link exists yet (the link from the logon screen is follow-up B); for testing open the path `/register` (Expo Go deep link or `router` in dev).
- `app/src/components/RegistrationForm.tsx`: fields username, e-mail, phone, password, repeat password (`secureTextEntry`), consent checkbox (a `Pressable` with `accessibilityRole="checkbox"` and `accessibilityState.checked`; no package), consent text, "Register" button, a result/error message area. Every input has `accessibilityLabel`; the field error is rendered next to the field and the message uses `accessibilityLiveRegion="polite"` / `accessibilityRole="alert"` so it is announced. Fonts follow system size; wrap in `ScrollView` + `KeyboardAvoidingView` so larger text fits.
- `app/src/lib/registrationValidation.ts`: pure functions, no I/O: username (trimmed, 3-20), e-mail format, phone (strip spaces/dashes, then `^\+?[0-9]{7,15}$`), password rules (min 8, upper, lower, digit, special; return the first unmet rule's message), match, consent, empty field. Returns a map `{ field: message }`.
- `app/src/services/registration.ts`: `registerMember(input)` returns a discriminated result `{ ok: true } | { ok: false, kind: 'username_taken' | 'email_taken' | 'network' | 'unknown' }`. Steps: call `getSupabase().rpc('username_available', { name })`; if false, return `username_taken`; call `auth.signUp({ email, password, options: { data: { username, phone, consent: true }, emailRedirectTo } })`; map `identities.length === 0` to `email_taken`; map thrown/network errors and other errors to `network`/`unknown`. The password only goes into this one call, is never logged and never put in state outside the input.
- `app/src/constants/consent.ts`: placeholder consent text naming username, e-mail, phone number and password, "no tracking", "deleted when you cancel your account".
- State handling: `submitting` flag disables the button and ignores a second press (AC-8); inputs are controlled state and never cleared on failure; on success show the confirmation message (AC-1) and hide the form values' submit. Error state: short message for network/server failure. Loading: button shows "Registering..." Empty: not applicable. Offline: same error as AC-8, nothing queued.

## 5. Data and backend (Supabase)
New migration `supabase/migrations/20261204000000_req5_member_profiles.sql` (additive; applied by a human).

```sql
-- Public to logged-in members: only the display name
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null check (char_length(username) between 3 and 20),
  created_at timestamptz not null default now()
);
create unique index profiles_username_lower_key on public.profiles (lower(username));

-- Private to the owner: phone and consent time (e-mail stays in auth.users, not duplicated)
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
```

- RLS summary: both tables default deny; `profiles` readable by any logged-in member (username only, no other columns); `profile_private` readable only by its owner; nobody can write from the app. Phone is never in a table other members can read.
- Auth impact: the phone is stored in our table, NOT in Auth's phone field (that would switch on SMS/phone auth). Sign-up metadata also remains in `auth.users.raw_user_meta_data`, visible only to the owner via their own session and to the project owner.
- Race on the username (two sign-ups at once) hits the unique index, the trigger fails, Supabase returns a generic server error, shown as the AC-8 error; retry then reports the taken name.
- Human dashboard settings (not code): Authentication > "Confirm e-mail" ON; password policy min 8 plus lower/upper/digit/symbol; set Site URL / redirect so the confirmation link lands somewhere sensible (a simple page is enough; deep-linking back to the app comes with follow-up B).

## 6. Dependencies and permissions
- New packages: none. Uses `@supabase/supabase-js`, `AsyncStorage` and `react-native` already installed.
- New app permissions: none.

## 7. Threats and mitigations
- Password exposure: sent only to `auth.signUp` over HTTPS; never logged, stored or kept after submit; fields use `secureTextEntry`; error messages never echo it.
- Information disclosure: phone/consent in `profile_private` with owner-only select; username-only table is the only one shared. Client cannot select others' private rows.
- Tampering: no client write policies; consent time comes from `now()` in the trigger; consent flag is enforced server-side, so a forged API call without consent fails. Phone/username constraints are repeated in the database. Client-side password rules can be bypassed by calling the API directly, so the Auth password policy (dashboard setting above) is the real enforcement.
- User enumeration / abuse: `username_available` (callable without login) and the taken-e-mail response reveal that a username/e-mail exists. Accepted for a closed group of about 50 friends, per owner; Supabase's built-in rate limits on sign-up apply. Bulk fake accounts are limited by e-mail confirmation.
- Secrets: only the public anon key; no service role key. The trigger function uses `security definer` with an empty `search_path` to avoid hijacking.

## 8. Test strategy hints (for the Test Designer)
- Pure unit tests (`registrationValidation`): AC-2 (each password rule names the unmet rule), AC-3, AC-4, AC-7 (empty, username 2/3/20/21 chars, bad e-mail, phone with spaces/dashes, `+`, 6/7/15/16 digits).
- Screen tests of `RegistrationForm` with `@testing-library/react-native`, mocking `@/lib/supabase` `getSupabase` to return `{ auth: { signUp }, rpc }`:
  - AC-1: valid form calls `signUp` once with email, password, `options.data` containing username, phone and `consent: true`; the confirmation message appears.
  - AC-2/3/4/7: invalid input shows the message and `signUp` / `rpc` are not called.
  - AC-5: `rpc` resolves `{ data: false }` -> message asks for another username, inputs kept, `signUp` not called.
  - AC-6: `signUp` resolves `{ data: { user: { identities: [] } }, error: null }` -> message asks for another e-mail, values kept.
  - AC-8: `signUp` rejects / returns an error -> short error, values kept; with a never-resolving promise the button is disabled and a second press leaves `signUp` called once.
  - Accessibility: fields, checkbox (role `checkbox`, checked state) and button have labels; password inputs have `secureTextEntry`.
- The SQL (RLS, trigger) cannot run in jest; it is covered by the reviewer's reading and the manual checks with the real project.

## 9. Rollout and rollback
Order: (1) human reviews and applies the migration, (2) human sets the dashboard settings, (3) merge the app PR. The migration is additive, so the old app keeps working.
Rollback: revert the app PR, then run (human) `drop trigger on_auth_user_created on auth.users; drop function public.handle_new_user(); drop function public.username_available(text); drop table public.profile_private; drop table public.profiles;`. This permanently deletes the stored usernames, phones and consent times; the accounts stay in Supabase Auth and can be removed in the dashboard if desired. Export the tables first if any real members registered.

## 10. Open questions
None
