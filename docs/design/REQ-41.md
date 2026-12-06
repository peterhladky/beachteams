# Design: REQ-41 Add external players by e-mail or WhatsApp when creating a team

Status: draft   Risk: high   Requirement: #41

## 1. Context and goal
In the create-team form the owner adds people without an account as external players (name + e-mail or WhatsApp number) (AC-1 to AC-4) and saves them with the team (AC-5). If an entered e-mail belongs to a confirmed member, that member becomes a normal player instead (AC-6). The owner sees the contact in the expanded team, members see only name + "external" (AC-7, AC-8). All security decisions (who may read a contact, matching, cleanup) are made by the database; the app only sends a list. Replacing an external player at registration (#53), editing, adding to or removing from an existing team are out of scope.

## 2. Options considered
| Option | Pros | Cons |
|---|---|---|
| A (chosen) | Two new tables: `team_external_players` (id, team, name; readable by team members) and `team_external_contacts` (kind, value; readable by the team owner only). Written only by a new `create_team` overload. Names and counts reach members with plain RLS selects; the contact is protected by its own table policy | Two tables; one more SQL function overload |
| B | One table with name and contact, members get names through a masking `security definer` function | One table, but the player count and the list then need extra functions, and a policy mistake would leak contacts together with names |

## 3. Decision
Option A. Separating the contact into its own table makes "only the owner can read it" a single, easy-to-review policy and lets the existing `team_members(count)` style count work for everyone. Clients get no insert/update/delete policy on either table; the only write path is the 13-argument `create_team`, which takes `p_external jsonb` (array of `{name, kind, contact}`), validates and normalises everything on the server, and does the AC-6 e-mail match. The 11- and 12-argument functions stay untouched (older installed apps keep working).

## 4. App changes
- Screens / routes: no new route. An "External players" section is added to `TeamForm` (`app/src/components/TeamForm.tsx`) below "Members".
- Components, hooks, services:
  - `app/src/components/ExternalPlayerPicker.tsx` (new): name `TextInput` ("Player name"), "E-mail" / "WhatsApp" choice (two `Pressable`s, role `radio`, `accessibilityState.selected`), contact `TextInput` (keyboard type follows the choice: `email-address` / `phone-pad`; no autocorrect, no autocapitalize), "Add" button, the note "Only add people who agree.", one inline error text, and the added list: each row shows the name and the text "external", with a button, label "Remove <name>". No fixed heights (large text).
  - `app/src/lib/externalPlayerValidation.ts` (new, pure): `validateExternalPlayer(input, existingExternal, chosenMembers)` returns `{ ok: true, player } | { ok: false, error }`. Name: trimmed, 3 to 20 characters, unique ignoring case against added external players and chosen app users (AC-2). E-mail: trimmed, lower-cased, plausible format (reuse the e-mail check of `registrationValidation.ts` if exported, else a simple `x@y.z` check), unique ignoring case. WhatsApp: spaces removed, must match `^\+[0-9]{8,15}$`, unique (AC-3). Error messages never repeat the contact.
  - `app/src/services/teams.ts`: `createTeam(values, memberIds, externalPlayers)` (third argument, always an array, `[]` when none) sends `p_external: [{ name, kind: 'email' | 'whatsapp', contact }]`. `listTeamPlayers` also reads `from('team_external_players').select('name, team_external_contacts(kind, value)').eq('team_id', teamId)` next to the existing `team_players` call and returns `TeamPlayer = { username: string; isOwner: boolean; isExternal: boolean; contact: string | null }` (contact is `null` for members because RLS returns no contact row). If either call fails the result is `{ ok: false }` (existing error + retry UI). `listMyTeams` selects `team_members(count), team_external_players(count)` and `players` = sum of both counts.
  - `app/src/components/TeamPlayers.tsx`: registered players first (existing order), then external players sorted by lower-cased name. External row text: `<name> (external)`; for the owner a second line shows the contact; `accessibilityLabel` = `<name>, external` plus `, <contact>` when present. "external" is text, not only style (accessibility).
  - `app/src/constants/teamTexts.ts`: new texts (section title, labels, note, errors such as "Please enter 3 to 20 characters.", "This name is already in the list.", "That does not look like an e-mail address.", "Use an international number like +421 900 000 000.", "This contact is already in the list.", "external").
- State handling: `TeamForm` keeps `externalPlayers` in its own state next to `members` (not part of `TeamFormValues`). "Add" validates; on error nobody is added and the typed values stay; on success the player is appended and name + contact fields are cleared (kind choice kept). Save sends the list once; on failure the existing `saveError` path keeps the form, chosen members and all external players, and Save retries (offline AC). On success the form closes as before. The players panel keeps its loading / error+retry states. Owner's own e-mail or an e-mail of a registered member: the app cannot know, the server decides (AC-6).
- Logging: dev logging keeps only error code and message; never the form values or contacts.

## 5. Data and backend (Supabase)
New migration `supabase/migrations/20261208000000_req41_external_players.sql` (additive; applied by a human):

```sql
create table public.team_external_players (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  name text not null check (char_length(name) between 3 and 20),
  created_at timestamptz not null default now()
);
create unique index team_external_players_name_key on public.team_external_players (team_id, lower(name));

-- contact: only for the team owner; one row per external player, same lifetime
create table public.team_external_contacts (
  external_id uuid primary key references public.team_external_players(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  kind text not null check (kind in ('email','whatsapp')),
  value text not null check (
    (kind = 'email'    and char_length(value) <= 254 and value ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
 or (kind = 'whatsapp' and value ~ '^\+[0-9]{8,15}$')),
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
-- No insert/update/delete policies: default deny for clients.

-- create_team, 13 arguments: the 11- and 12-argument versions stay untouched.
create function public.create_team(
  p_season text, p_year smallint, p_place text, p_court text, p_weekday smallint,
  p_start_time time, p_end_time time, p_season_start date, p_season_end date,
  p_total_charge numeric, p_charge_per_person numeric, p_member_ids uuid[], p_external jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
-- Body = the 12-argument body (owner from auth.uid(), member checks, team + owner + members), plus:
--  * require p_external null or a jsonb array with at most 50 elements (technical safeguard, not a product limit), else raise 'invalid external players' (message never contains contact data)
--  * for each element: name = trim(name); kind in ('email','whatsapp'); contact = trim, e-mail lower-cased, WhatsApp with spaces removed
--  * kind = 'email': look up a confirmed account:
--      select p.id from auth.users u join public.profiles p on p.id = u.id
--      where u.email_confirmed_at is not null and lower(u.email) = contact
--    - found and <> owner: insert into team_members (team, id, 'player') on conflict do nothing; store NOTHING for this element
--    - found and = owner: skip the element (the owner is already in the team)
--    - not found (or unconfirmed account): insert into team_external_players, then into team_external_contacts
--  * kind = 'whatsapp': always insert both rows (never matched)
--  * constraints and unique indexes reject invalid or duplicate input; the whole call then fails and nothing is saved
-- Everything runs in the one function call = one transaction.
$$;
revoke all on function public.create_team(text, smallint, text, text, smallint, time, time, date, date, numeric, numeric, uuid[], jsonb) from public, anon;
grant execute on function public.create_team(text, smallint, text, text, smallint, time, time, date, date, numeric, numeric, uuid[], jsonb) to authenticated;
```
The Developer writes the full function body from the 12-argument version in `20261206000000_req40_team_members_search.sql` plus the rules in the comment block above.

- Row Level Security: both tables have RLS on and default deny. `team_external_players`: select for members of that team (`is_team_member`), no client writes. `team_external_contacts`: select only for the team owner (`is_team_owner`), no client writes. `anon` has no access. Members, owners of other teams and unrelated accounts get zero contact rows.
- Storage buckets: none. Auth impact: none; only `auth.users.email` and `email_confirmed_at` are read inside the `security definer` function; no service-role key, publishable key only.
- Migration plan: additive (2 tables, 1 helper, 1 function overload). Reversible (see section 9).
- Deletion (requirement manual check): contacts cascade with their external player and with the team (`team_id` foreign key); deleting the owner account deletes teams and thus all contacts. Matching a registered member stores no contact at all.
- Call shape: `rpc('create_team', { ...existing params, p_member_ids, p_external })`; PostgREST picks the overload by argument names.

## 6. Dependencies and permissions
- New packages: none.
- New app permissions: none (the contact is typed by hand; no contacts, location, camera or microphone).

## 7. Threats and mitigations
- Broken access control / information disclosure (main risk): contact lives in its own owner-only table; members read only names. No client write policies; the sole write path is `create_team` with owner from `auth.uid()`. Review the two policies and run the three-account manual check before applying.
- Spoofing / tampering: the client sends no owner id, team id or role; kind, formats and uniqueness are re-validated by table constraints, so a modified app cannot store invalid or duplicate contacts.
- Enumeration: entering an e-mail reveals to the owner that the account exists (only as a username on the team). Accepted by the owner in #41; no e-mail is ever returned, and only confirmed accounts match.
- Contact leakage via errors/logs: server exceptions are generic, client messages never repeat the contact, dev logs print only code and message.
- Abuse (adding people without consent): note "Only add people who agree."; nothing is sent to e-mail or WhatsApp in this requirement; removal and team delete belong to #47 / #44.
- Injection: JSON elements are read as typed values and inserted by parameterised SQL; formats enforced by `check` constraints.
- Denial of service: payload capped at 50 elements on the server.

## 8. Test strategy hints (for the Test Designer)
- Pure unit tests of `externalPlayerValidation`: name 2/3/20/21 characters, blanks trimmed, case-insensitive duplicates against external players and chosen members (AC-2); e-mail plausible/invalid, duplicate ignoring case; WhatsApp `+` plus 7/8/15/16 digits, spaces allowed, duplicate number (AC-3).
- Screen tests of `TeamForm` with mocked `services/teams` and `expo-router` (existing pattern): AC-1 labels, choice, note, "Add"; AC-2/AC-3 an error is shown and the list stays empty; AC-4 the player appears with "external", fields cleared, "Remove <name>" removes it; AC-5 `createTeam` is called once with the values, the member ids and exactly the external players (`{name, kind, contact}`), `[]` when none, and a failed call keeps everything and Save retries. The old REQ-33/REQ-40 AC-5 call-argument tests are replaced (see "Replaced criteria").
- Screen test of `TeamPlayers` / My Teams with mocked `listTeamPlayers`: AC-7 owner row shows name, "external" and contact; AC-8 a row with `contact: null` shows no e-mail or number anywhere; the player count (`players`) comes from the service. Replaces the REQ-39 AC-7 "no e-mail" check for owners only.
- Unit tests of `services/teams.ts` with a mocked Supabase client: `createTeam` sends `p_external` and no owner/role/team id; `listTeamPlayers` merges the RPC rows and external rows, maps contacts to `null` when no contact row is returned, returns `ok: false` when either call errors; `listMyTeams` adds both counts.
- Not automatable (manual, human reviews the SQL): RLS with three accounts, AC-6 matching of confirmed e-mail ignoring case and that no contact is kept, cascade deletion, phone keyboard/large text.

## 9. Rollout and rollback
Order: (1) human reviews and applies the migration, (2) merge and ship the app. If the app ships first, saving a team fails with the normal friendly save error until the migration is applied.
Rollback: revert the app PR (the older app keeps using the untouched 12-argument `create_team`). Optionally `drop function public.create_team(text, smallint, text, text, smallint, time, time, date, date, numeric, numeric, uuid[], jsonb); drop table public.team_external_contacts; drop table public.team_external_players; drop function public.is_team_owner(uuid);`. Dropping the tables permanently deletes the stored external names and contacts (this is also the desired privacy clean-up). Registered members that were matched by e-mail stay as normal team members; to undo them the owner would delete those `team_members` rows by hand.

## 10. Open questions
None
