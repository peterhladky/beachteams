# Design: REQ-87 Cancel a replacement offer with an optional note

Status: draft   Risk: high   Requirement: #87

## 1. Context and goal
The creator of an offer, or the owner of its team, can cancel it with an optional note of up to 200 characters (AC-1..AC-4). Members who hold a place see it as "Cancelled" in red with the note in My replacements (AC-5), recipients without a place do not see it (AC-6), the play leaves the holders' Play calendar and their "(R)" entry (AC-7), and its players are free for a new offer (AC-8). Editing offers and notifications are out of scope.

## 2. Options considered
| Option | Pros | Cons |
|---|---|---|
| A (chosen) Keep the offer row and mark it cancelled (`cancelled_at`, `cancel_note`); one write function `cancel_replacement_offer`; existing read functions get a "not cancelled" filter | Holders can still see it with its note (AC-5); additive; same pattern as REQ-80..83; no client write access | Several existing functions are replaced in one migration |
| B Delete the offer and its applications, and tell applicants some other way | Simple reads | Applicants could not see "Cancelled" or the note (AC-5); needs a second table for messages |

## 3. Decision
Option A.
- `replacement_offers` gets `cancelled_at timestamptz` and `cancel_note text` (max 200, checked by the database). Cancelling cannot be undone (no function clears them).
- To free the players (AC-8) while the offer row stays, `replacement_offer_players` gets `cancelled boolean not null default false`, set in the same transaction as the cancel. The two unique indexes (`rop_user_key`, `rop_ext_key`) are recreated as `... and not cancelled`, so the database still rejects a second *active* offer for the same player and play, but allows a new one after a cancel.
- One new read function `play_cancellable_offers(p_team, p_play_date)` tells the play pop-up which offers I may cancel (AC-1). The client never decides this alone; the server also re-checks in the write function.
- A cancelled offer is shown by `my_replacement_offers` only to members who hold a place (AC-5, AC-6), until its play date has passed. Its places count and buttons are not shown (REQ-82 AC-1/AC-5 replaced).

## 4. App changes
- Screens / routes / navigation: no new route. The play details (expanded play in `PlayDayDetails`) get an "offers you can cancel" block; a small confirmation `Modal` opens from it.
- Components, hooks, services:
  - `app/src/services/replacementOffers.ts`:
    - `listCancellableOffers(teamId, date): Promise<{ ok: true; offers: { id: string; playerNames: string }[] } | { ok: false }>` -> `rpc('play_cancellable_offers', { p_team, p_play_date })`.
    - `cancelOffer(offerId, note: string | null): Promise<{ ok: true } | { ok: false }>` -> `rpc('cancel_replacement_offer', { p_offer, p_note })`; no server text is returned.
    - `MyOffer` gains `cancelled: boolean` and `cancelNote: string | null`; `listMyReplacementOffers` maps `cancelled` and `cancel_note`.
  - `app/src/hooks/usePlayOffers.ts` (new, same pattern as `usePlayReplacements`: `loading | error | ready`, stale-response guard, `retry`).
  - `app/src/hooks/useCancelOffer.ts` (new): holds `note`, `busy`, `failed`; `submit()` returns at once if `busy` (a ref, so a second press sends nothing, AC-3), trims the note and sends `null` when empty, keeps the note on failure (AC-4).
  - `app/src/components/CancelOfferModal.tsx` (new): title "Cancel this offer?", `TextInput` labelled "Reason or apology (optional)" with `maxLength={200}`, buttons "Cancel offer" and "Keep offer" (AC-2). Buttons have roles and accessible names; "Keep offer" only closes. A friendly error text with `accessibilityRole="alert"` on failure.
  - `app/src/components/PlayDayItem.tsx` (`PlayDayDetails`): shown only when `canCallForReplacement(play)` (not a replacement-only play, today or later). Each offer from `usePlayOffers` renders one line (the names of the players to be replaced) and a "Cancel offer" button (AC-1). After a successful cancel, reload offers and replacements (`retry` of both hooks) so the button and the "(R)" entries disappear (AC-3, AC-7).
  - `app/src/components/ReplacementOfferCard.tsx`: if `offer.cancelled`, render a red-bordered card with the text "Cancelled" (text, not colour alone; dark red `#B00020` on white), the note as an extra line when present, the players as today, and no places count, no "Apply", no "Take back" (AC-5).
  - `app/src/constants/offerTexts.ts`: new texts in English and Slovak (`cancelOffer`, `cancelTitle`, `cancelNoteLabel`, `keepOffer`, `cancelError`, `cancelled`, `offersLoadFailed`); the note itself is not translated.
- State handling: loading of the offers block shows nothing extra (the play players spinner is already there); load error shows a short alert plus "Try again" for that block only, players stay visible; empty = nothing shown. Cancel failure (server or no network) shows the friendly message, keeps the note and the modal open (AC-4). Text scales with system size; no fixed heights.
- No change to `MyReplacementsScreen` logic other than passing the new fields: the list is exactly what the server returns (AC-6).

## 5. Data and backend (Supabase)
- Migration `supabase/migrations/20261223000000_req87_cancel_replacement_offer.sql`, additive except that existing functions are replaced and two indexes are recreated.
- Tables / columns (SQL sketch):
```sql
alter table public.replacement_offers
  add column cancelled_at timestamptz,
  add column cancel_note text check (cancel_note is null or char_length(cancel_note) between 1 and 200);
alter table public.replacement_offer_players add column cancelled boolean not null default false;

drop index public.rop_user_key;  drop index public.rop_ext_key;
create unique index rop_user_key on public.replacement_offer_players (team_id, play_date, user_id)
  where user_id is not null and not cancelled;
create unique index rop_ext_key on public.replacement_offer_players (team_id, play_date, external_id)
  where external_id is not null and not cancelled;

create function public.cancel_replacement_offer(p_offer uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_o public.replacement_offers%rowtype; v_note text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select * into v_o from public.replacement_offers where id = p_offer for update;  -- serialises double cancels
  if not found or not (v_o.created_by = v_uid or public.is_team_owner(v_o.team_id)) then
    raise exception 'not allowed';                 -- same answer for "missing" and "not yours"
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
```
- Existing functions replaced (`create or replace`, same signature unless noted; copy the current body from the named migration and add only the listed condition):
  - `replacement_offer_players(uuid, date)` (REQ-80): `in_offer` counts only rows with `rp.cancelled = false` (AC-8).
  - `replacement_offer_visible_to(uuid, uuid)` (REQ-82): add `and o.cancelled_at is null`, so nobody can apply for a cancelled offer.
  - `withdraw_replacement_application(uuid)` (REQ-82): add `and o.cancelled_at is null` to the existence check (a cancelled offer is read-only for holders).
  - `holds_replacement_place(uuid, date)`, `play_replacements(uuid, date)` (REQ-83): add `and o.cancelled_at is null` (AC-7; this also stops `play_player_names` showing the team to a holder of a cancelled place).
  - `my_plays(int, int)` (REQ-83): add `and o.cancelled_at is null` in the replacement branch (AC-7).
  - `my_replacement_offers()` (REQ-82; return type gains `cancelled boolean, cancel_note text`, so drop and recreate): a non-cancelled offer follows the current rules; a cancelled offer is returned only when `i_hold_place` (AC-5, AC-6), still only for active teams and play date today or later; `cancel_note` is returned only for a cancelled offer the caller holds a place in, otherwise null.
- Row Level Security: no new table. `replacement_offers`, `_players`, `_recipients`, `_applications` keep their existing policies (select only for creator/owner, or own row); still no insert/update/delete policy for clients, so `cancelled_at`, `cancel_note` and `cancelled` can only change through `cancel_replacement_offer`. The creator and owner can read the note through the existing `ro_select` policy (intended). Applicants read it only through `my_replacement_offers`. New functions are `security definer`, `search_path = ''`, not executable by `anon`.
- Storage / auth impact: none. No service-role key anywhere.
- Migration plan: applied by a human; the app shipped after. Old app against the new database: cancelled offers would be missing from lists (filters are server side), which is safe; the cancelled-card and the button only appear with the new app.

## 6. Dependencies and permissions
- New packages: none (`TextInput` and `Modal` are part of React Native).
- New app permissions: none.

## 7. Threats and mitigations
- Broken access control: cancel is decided on the server (`created_by = auth.uid()` or `is_team_owner`); another member or an outsider gets the same generic error; double cancel is rejected under the row lock; past plays are rejected. The button is only a convenience.
- Information disclosure: the note is returned only to holders of a place (and readable by creator/owner via the existing policy); recipients without a place, teammates and outsiders never get a cancelled offer. `play_cancellable_offers` returns rows only for the creator or team owner and only names of players of an offer they control. No contact data anywhere.
- Harassment / abuse: the note is free text shown to people who applied. Limited to 200 characters on client and server, plain `Text` (no links or markup), no reporting/moderation in scope; accepted for a friends' community, and only creator/owner can write it.
- Injection: typed parameters, no dynamic SQL; the note is rendered as plain text.
- Errors: no server text reaches the screen; dev-only logging as in the other services.
- Data integrity: cancel and the player release happen in one transaction; the filtered unique indexes keep the "one active offer per player and play" rule.

## 8. Test strategy hints (for the Test Designer)
- Screen tests with `services/replacementOffers` and `services/plays` mocked:
  - AC-1: `PlayDayDetails` shows "Cancel offer" per offer returned by `listCancellableOffers`; none when the list is empty, for a past date, or for an `asReplacement` play (the server decides who; the screen only shows what it returns).
  - AC-2: the modal text, the field with `maxLength` 200 and accessible label, "Keep offer" closes and `cancelOffer` is not called.
  - AC-3: one press calls `cancelOffer(offerId, trimmedNote)` once (`null` for an empty or blank note); a second press while the promise is pending does nothing; after success the offers are reloaded and the button is gone.
  - AC-4: `cancelOffer` resolves `{ ok: false }` (and a rejecting case): friendly text without server details, note kept, retry works, "Keep offer" closes.
  - AC-5: `ReplacementOfferCard` with `cancelled: true`: text "Cancelled", note line, no Apply / Take back / places count; without note no extra line.
  - AC-6, AC-7, AC-8: shown only what the mocked service returns (`MyReplacementsScreen`, `PlayDayDetails` replacements).
- Service unit tests: `cancelOffer` and `listCancellableOffers` call the right `rpc` names and parameters and map errors to `{ ok: false }`; `listMyReplacementOffers` maps `cancelled` and `cancel_note`.
- The server rules (AC-1, AC-3, AC-6..AC-8 on the database side) are covered by a unit test that reads the migration text (checks creator/owner test, not-cancelled, past-day and note-length checks, `for update`, grants only to `authenticated`, the `cancelled_at is null` filters, the partial unique indexes) plus the manual three-account check in the requirement.
- Replaced criteria: the existing acceptance tests of REQ-80 AC-6, REQ-81 AC-1/AC-3, REQ-82 AC-1/AC-5, REQ-83 AC-1/AC-9 need updated versions from the Test Designer.

## 9. Rollout and rollback
Human applies the migration, then ships the app. Rollback is not just "revert the PR": cancelled offers are data. Order: (1) decide about cancelled offers: `delete from public.replacement_offers where cancelled_at is not null;` (players, applications and recipients go with them by cascade; the notes are lost) - otherwise they would come back as active offers; (2) recreate the replaced functions from their previous migrations (20261214, 20261216, 20261220); (3) recreate `rop_user_key` and `rop_ext_key` without the `not cancelled` part; (4) `drop function public.cancel_replacement_offer(uuid, text), public.play_cancellable_offers(uuid, date);` (5) drop the columns `cancelled_at`, `cancel_note` and `cancelled`. Then revert the app PR. Cancelling itself cannot be undone by users.

## 10. Open questions
None
