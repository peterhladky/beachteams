# Design: REQ-80 Create and save a replacement offer from a play pop-up

Status: draft   Risk: high   Requirement: #80

## 1. Context and goal
The play pop-up of the Play calendar (REQ-73) gets a `Call for replacement` button for plays of today or later. It opens an offer form: choose players to replace (AC-2), optional charge (AC-3), optional recipients (AC-4), save (AC-5). Players already in an offer are blocked (AC-6), failures keep the entries (AC-7), closing saves nothing (AC-8). Nobody is notified and recipients see nothing yet.

## 2. Options considered
| Option | Pros | Cons |
|---|---|---|
| A (chosen) 3 new tables with RLS (select for creator and team owner only); one write function `create_replacement_offer`; two read functions for the form data | Same pattern as `create_team`/`my_plays`; all rules (AC-1, 3, 6) enforced in one transaction on the server; no direct client writes | More SQL than a plain insert |
| B Clients insert straight into the tables with RLS `with check` | Less SQL | Rules like "play date is a real play", scale of charge and "players belong to the team" are awkward in policies; multi-table insert is not atomic |

## 3. Decision
Option A. No new package. The form is shown inside the existing pop-up `Modal` (the pop-up switches between "players" view and "offer form" view), because nested modals are unreliable on iOS. The charge is one optional amount for the whole offer (same for every replaced player, as agreed in the issue). "Open offer" is simply "an offer exists", because cancelling/expiring offers is out of scope; the follow-up that adds cancel/edit must decide how a cancelled offer frees its players.

## 4. App changes
- `app/src/components/PlayPlayersModal.tsx`: new props `date`, `teamId`. Shows button `Call for replacement` (role button) only when `!isPastDay(date)`. After a successful save it returns to the players view and shows "Offer saved." (`accessibilityRole="alert"`). The offer form lives in the same Modal, so closing the form (AC-8) just switches back; nothing is saved.
- `app/src/components/ReplacementOfferForm.tsx`: sections "Who needs a replacement?" (all team players, owner/external tagged, you tagged "(you)"; checkbox-style rows with role `checkbox` + `accessibilityState.checked`, plus a visible "Selected" text/mark, so selection is not colour only; players already in an offer are disabled with the text "Already in an offer"), "Charge per player (EUR, optional)" (`TextInput`, decimal keyboard), "Who should be contacted? (optional)" (list of registered users by name, same checkbox rows; hint "If nobody is selected, every player gets the offer"), buttons `Save offer` and `Cancel`. Scrollable, wraps with text size.
- `app/src/hooks/useReplacementOffer.ts`: loads the two lists via the service (loading/error/ready, retry, latest-request guard as `usePlayPlayers`), holds selections and charge text, runs validation, calls save, exposes `saving`, `message` (friendly validation or error text), `saved`. Entries are kept on failure (AC-7). Double-press guarded by `saving`.
- `app/src/lib/offerValidation.ts` (pure): `parseCharge(text) -> { ok: true, charge: number | null } | { ok: false }`: trim; empty -> null; accept `^\d{1,3}([.,]\d{1,2})?$` (comma treated as dot), value 0 -> null, > 100 -> invalid. `isPastDay(date, now)`: compares `YYYY-MM-DD` with the device's local date. Add to `calendarGrid`-style unit tests.
- `app/src/services/replacementOffers.ts`: `listOfferPlayers(teamId, date)`, `listReplacementCandidates(teamId)`, `saveOffer({...})`; same `{ ok }` style, lazy `client()`, dev-only error logging as `services/plays.ts`. `saveOffer` returns `{ ok: false, reason: 'duplicate' | 'failed' }` (SQLSTATE `23505` / error text `already in an offer` -> `duplicate`); no server message is ever shown.
- `app/src/constants/offerTexts.ts`: all friendly texts (button, headings, "Select at least one player.", "Enter a charge from 0 to 100 euro with up to 2 decimals.", "Already in an offer", "Offer saved.", load/save errors, "Try again").
- States: loading (`ActivityIndicator` with label) -> error with "Try again" (also offline; AC-7) -> ready. Empty candidate list shows "No other registered users yet." and saving stays possible. Save error -> message under the buttons, form stays.

## 5. Data and backend (Supabase)
Migration `supabase/migrations/20261214000000_req80_replacement_offers.sql` (additive, applied by a human).

```sql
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

create table public.replacement_offer_players (          -- players to replace
  offer_id uuid not null,
  team_id uuid not null,
  play_date date not null,
  user_id uuid references auth.users(id) on delete cascade,
  external_id uuid references public.team_external_players(id) on delete cascade,
  foreign key (offer_id, team_id, play_date)
    references public.replacement_offers (id, team_id, play_date) on delete cascade,
  check ((user_id is null) <> (external_id is null))
);
-- the database rejects a second offer for the same player and play
create unique index rop_user_key on public.replacement_offer_players (team_id, play_date, user_id) where user_id is not null;
create unique index rop_ext_key  on public.replacement_offer_players (team_id, play_date, external_id) where external_id is not null;

create table public.replacement_offer_recipients (       -- none rows = meant for every player
  offer_id uuid not null references public.replacement_offers(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (offer_id, user_id)
);

alter table ... enable row level security;  revoke all on ... from anon;   -- all three tables
create policy ro_select on public.replacement_offers for select to authenticated
  using (created_by = (select auth.uid()) or public.is_team_owner(team_id));
create policy rop_select on public.replacement_offer_players for select to authenticated
  using (exists (select 1 from public.replacement_offers o where o.id = offer_id
                 and (o.created_by = (select auth.uid()) or public.is_team_owner(o.team_id))));
create policy ror_select ... same exists check on offer_id ...
-- No insert/update/delete policies: default deny. Only write path: create_replacement_offer.
```
(`is_team_owner` exists since REQ-41. Developer: wrap the `exists` subselect in a `security definer` helper if RLS recursion/perf is an issue; offers are only readable through the `replacement_offers` policy anyway.)

Functions (all `security definer`, `set search_path = ''`, `revoke ... from public, anon`, `grant execute ... to authenticated`):
- `replacement_offer_players(p_team uuid, p_play_date date)` returns `(user_id uuid, external_id uuid, name text, is_owner boolean, is_me boolean, in_offer boolean)`. Empty for non-members. `in_offer` = row exists in `replacement_offer_players` for that team/date (a plain flag, no offer details). Ordered owner first, then app users, then external, by `lower(name)`. Names only, no contact.
- `replacement_candidates(p_team uuid)` returns `(id uuid, username text)`: confirmed registered users (`auth.users.email_confirmed_at is not null`) with a profile, not in `team_members` of that team; empty for non-members; ordered by `lower(username)`; at most 50 rows (community size). No e-mail returned.
- `create_replacement_offer(p_team uuid, p_play_date date, p_user_ids uuid[], p_external_ids uuid[], p_charge numeric, p_recipient_ids uuid[]) returns uuid`. In one transaction it checks, raising a plain exception otherwise:
  1. `auth.uid()` not null and `is_team_member(p_team)`; team `active` (AC-1 owner or member, server side).
  2. `p_play_date >= (now() at time zone 'Europe/Bratislava')::date` (community lives in Slovakia) and the date is a real play: `extract(isodow from p_play_date) = weekday` and between `season_start` and `season_end` (AC-1).
  3. Players: ids de-duplicated, at least one in total, at most 50; each user id is in `team_members` of the team, each external id belongs to `team_external_players` of the team (AC-2).
  4. Charge: null or `0 <= p_charge <= 100` and `p_charge = round(p_charge, 2)`; 0 stored as null (AC-3).
  5. Recipients: de-duplicated, at most 50, each a confirmed profile and not in the team's `team_members` (AC-4); empty/null allowed.
  6. Inserts offer (`created_by = auth.uid()`), players, recipients. A second offer for the same player and play fails on the unique index (SQLSTATE 23505) and the whole call rolls back (AC-6).
- Storage buckets: none. Auth impact: none.
- Migration plan: additive (3 tables, 3 functions), no existing object changed.

## 6. Dependencies and permissions
- New packages: none. New app permissions: none.

## 7. Threats and mitigations
- Broken access control: no client write policies; the write function checks team membership from `auth.uid()`; ids of players/recipients are verified server-side so a crafted call cannot add foreign users, other teams' players or the same user as recipient and player. Select policies limit offers to creator and team owner; a non-member cannot read or create (manual RLS check in the requirement).
- Information disclosure: the two read functions return names, ids and a flag only, never e-mail or contacts, and nothing for non-members. `in_offer` is visible to every team member (needed for AC-6) but reveals no offer details. Recipient names are exposed to any signed-in user's candidate list the same way `search_members` already exposes usernames (community of at most 50).
- Tampering/validation: charge range, scale, play date (not past, real play day) and counts are enforced in SQL, not only in the form. Typed parameters, no dynamic SQL.
- Abuse/spam: no notification exists yet, so an offer reaches nobody; array size caps (50) bound work. Rate limiting is deferred to the notification follow-up (#86), where abuse becomes possible.
- Race: two members saving the same player at once -> unique index; the loser gets "already in an offer".
- Secrets: only the publishable key via `getSupabase()`; no service role anywhere.
- Time zone: "today" is judged on the server in Europe/Bratislava; the app hides the button using the device date. Near midnight or abroad the two may differ by a day; the server wins and the user sees the friendly save error.

## 8. Test strategy hints (for the Test Designer)
- Mock `../services/replacementOffers` (and `../services/plays` for the pop-up). Screen tests on the pop-up/form: AC-1 (button for today/future play, absent for past; use fixed system time), AC-2 (all players listed with tags, select, `Save offer` with none -> message and `saveOffer` not called), AC-3 (table of inputs: '', '0', '100', '12.5', '12,50' accepted; '-1', '100.01', '1.234', 'abc' -> message, no save), AC-4 (names only, selecting zero/one/many; assert the service payload), AC-5 (payload contains team, date, selected ids, charge or null, recipient ids; confirmation shown; form closed), AC-6 (`in_offer` player disabled, marked, others selectable), AC-7 (load failure and `ok:false` save -> friendly text, no server details, entries retained, retry works), AC-8 (Cancel -> back at pop-up, no save call).
- Unit tests: `parseCharge`, `isPastDay`, service mapping of rows and duplicate detection.
- AC-1/3/6 server rules, RLS and the unique index are manual SQL checks by the owner after applying the migration (listed in the requirement).

## 9. Rollout and rollback
- Order: human applies the migration, then the app is shipped. An app without the migration shows the load-error state in the form only.
- Rollback: revert the app PR, then `drop function public.create_replacement_offer(uuid, date, uuid[], uuid[], numeric, uuid[]); drop function public.replacement_offer_players(uuid, date); drop function public.replacement_candidates(uuid); drop table public.replacement_offer_recipients, public.replacement_offer_players, public.replacement_offers;`. Data warning: dropping the tables deletes all saved offers. Since nobody sees offers yet this is low impact; once follow-ups ship, back up or export first. Rows also disappear automatically with a deleted team or user (cascade).

## 10. Open questions
None
