# Design: REQ-82 Apply for a replacement offer, first come first served

Status: draft   Risk: high   Requirement: #82

## 1. Context and goal
A member who sees an offer on My replacements can apply for one place (one place per player marked "Needs replacement") after a confirmation, and take the application back. The server decides if a place is free (AC-1..AC-4, AC-6, AC-7). Full offers stay listed only for holders (AC-5). Cards show counts only, never who applied (AC-8). Replaces REQ-81 AC-1/2/8 (full offers hidden, buttons now exist).

## 2. Options considered
| Option | Pros | Cons |
|---|---|---|
| A (chosen) New table `replacement_offer_applications` (one row per held place), written only by two `security definer` functions; list function extended | Race-safe with a row lock on the offer; participation data is RLS-protected; same pattern as REQ-80/81; no client parameters except the offer id | Replaces `my_replacement_offers()` (return type changes) |
| B Counter column on `replacement_offers` plus a list of holders in an array | One table less | Counter drift, holder ids in a row readable by owner/creator (leaks who applied, conflicts with AC-8 until #83); hard to enforce "once per offer" |

## 3. Decision
Option A. No new package, no new permission. Eligibility ("offer is meant for me") reuses REQ-81's rule, moved into one private SQL helper so list and apply cannot disagree. Atomicity: `apply` locks the offer row (`select ... for update`), counts places, inserts; two simultaneous taps are serialised, exactly one gets the last place. "Once per offer" is the primary key `(offer_id, user_id)`.

## 4. App changes
- `app/src/services/replacementOffers.ts` (extend): `MyOffer` gets `placesTotal: number`, `placesTaken: number`, `iHoldPlace: boolean`. New `applyForOffer(offerId): Promise<{ok:true} | {ok:false; reason:'full'|'failed'}>` (rpc `apply_for_replacement_offer`; result text `'applied'` / `'full'`; any error or thrown exception is `failed`) and `withdrawApplication(offerId): Promise<{ok:true}|{ok:false}>` (rpc `withdraw_replacement_application`). No server message is returned; dev-only logging as existing functions.
- `app/src/hooks/useMyReplacementOffers.ts` (extend): adds `apply(offerId)`, `withdraw(offerId)`, `busyOfferId` (a `useRef` guard plus state so a second press while a request runs does nothing, AC-7) and `notice` (friendly message or null). The confirmation uses `Alert.alert` with "Apply" / "Cancel" (existing pattern in `LogoutButton`/`useManageTeams`); nothing is sent before "Apply" (AC-2). After success or `full` the hook reloads the list silently (old list stays visible, no loading flicker) so counts/visibility come from the server (AC-3, AC-4); `full` shows "This offer is already full." and `failed` shows "Could not apply. Please try again." / "Could not take back your application. Please try again." and leaves the cards untouched (AC-7). The notice is cleared on next action.
- `app/src/components/ReplacementOfferCard.tsx`: new props `onApply`, `onWithdraw`, `busy`. Shows text "K of N places taken" (AC-1); if `iHoldPlace`: text "You have a place" and button "Take back my application", else button "Apply" (only when K < N; the server never lists a full offer to a non-holder). Buttons: `accessibilityRole="button"`, label, `disabled` while busy, min height 48, wrapping text. No names of applicants anywhere (AC-8).
- `app/src/components/MyReplacementsScreen.tsx`: renders the notice with `accessibilityRole="alert"` above the list, passes handlers. Still no pull-to-refresh.
- `app/src/constants/offerTexts.ts` (extend): `placesTaken(k, n)`, `youHavePlace`, `apply`, `takeBack`, `confirmTitle`, `confirmCharge(charge)` ("Charge: 5.00 EUR" / "Charge: No charge", reusing `formatCharge`), `applyFailed`, `withdrawFailed`, `offerFull`.
- Loading/empty/error/offline: unchanged for the list; apply/withdraw have no offline mode, failure = notice (AC-7).

## 5. Data and backend (Supabase)
Migration `supabase/migrations/20261216000000_req82_apply_for_offer.sql` (applied by a human):

```sql
create table public.replacement_offer_applications (
  offer_id uuid not null references public.replacement_offers(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (offer_id, user_id)
);
alter table public.replacement_offer_applications enable row level security;
revoke all on public.replacement_offer_applications from anon;
create policy roa_select_own on public.replacement_offer_applications
  for select to authenticated using (user_id = (select auth.uid()));
-- no insert/update/delete policies: default deny; writes only via the functions below
```

Private helper (not callable by clients; `revoke all ... from public, anon, authenticated`):
`public.replacement_offer_visible_to(p_offer uuid, p_uid uuid) returns boolean` - true when: caller is a confirmed profile; team active; `play_date >= (now() at time zone 'Europe/Bratislava')::date`; `t.owner_id <> p_uid`; not a team member; and (no recipients rows or p_uid is a recipient). This is exactly REQ-81's predicate.

`public.apply_for_replacement_offer(p_offer uuid) returns text` (`security definer`, `search_path = ''`):
1. `auth.uid()` null -> raise. 2. `select ... from replacement_offers where id = p_offer for update` (not found -> raise 'not allowed'). 3. `replacement_offer_visible_to` false -> raise 'not allowed' (same message as not found, no existence leak). 4. Already holds a place -> raise 'already applied' (the primary key also guarantees it). 5. `count(*)` of `replacement_offer_players` for the offer = N, count of applications = K; K >= N -> `return 'full'`. 6. insert; `return 'applied'`.

`public.withdraw_replacement_application(p_offer uuid) returns void`: requires `auth.uid()`; offer's play day today or later and team active; `delete ... where offer_id = p_offer and user_id = auth.uid()`; no row deleted -> raise 'not found'. Only the applicant's own row can ever be deleted (user id comes from `auth.uid()`, not a parameter).

`public.my_replacement_offers()` is dropped and recreated (return type gains `places_total int, places_taken int, i_hold_place boolean`; everything else as in REQ-81). The offer is listed when `replacement_offer_visible_to`-equivalent conditions hold **or** the caller holds a place (a holder stays listed even if it became full; the rule "not full or I hold a place" is added, AC-5). Counts only; no user ids returned (AC-8). Grants as before: `revoke all ... from public, anon; grant execute ... to authenticated` for the three public functions.

- Privacy: `replacement_offer_applications` is selectable only by the applicant (own row); owner/creator/teammates cannot read it until #83/#85. Rows vanish on withdraw and via `on delete cascade` when the account or offer is removed.
- Migration plan: one new table, two new functions, one helper, one function replaced. Not purely additive because `my_replacement_offers` changes shape; the old app version calling it keeps working (extra columns are ignored by the old mapping), but it would then show full offers for holders only, which is the intended new rule. Storage/auth: none.
- Size: expected about 300 changed lines including tests; if the Developer sees it exceeding, report it instead of splitting silently.

## 6. Dependencies and permissions
- New packages: none (`Alert` is React Native). New app permissions: none.

## 7. Threats and mitigations
- Broken access control: eligibility computed server-side from `auth.uid()` in a private helper shared by list and apply; non-recipients, teammates, owner, past plays, inactive teams and unconfirmed accounts are refused; "not found" and "not allowed" are indistinguishable. Direct table writes denied (no write policies); helper not executable by clients.
- Race / overbooking: row lock on the offer serialises applicants; primary key stops a double place.
- Information disclosure: counts only; applicant ids never leave the server except the caller's own flag; RLS on the new table is own-row only. Error messages from the server are never shown.
- Abuse: repeated apply/withdraw is out of scope (no limit); effect is bounded to one row per user and offer. Applying commits to a charge, hence the confirmation.
- Time zone: "today" is Europe/Bratislava as in REQ-80/81.
- Secrets: only the publishable key; no service role.

## 8. Test strategy hints (for the Test Designer)
- Mock `../services/replacementOffers` (`listMyReplacementOffers`, `applyForOffer`, `withdrawApplication`) and `Alert.alert` (spy; invoke the "Apply" button's `onPress` to confirm). Render `MyReplacementsScreen`.
- Screen tests: AC-1 (text "K of N places taken", Apply button), AC-2 (alert title/text for amount and "No charge", buttons Apply/Cancel, service not called before confirm or after Cancel), AC-3 (after confirm, service called once with offer id, list reloaded, "You have a place" + "Take back my application"), AC-4 (`reason:'full'` -> friendly message, reload, no place), AC-5 as service-ordering only on the client (rule is server-side), AC-6 (withdraw -> reload -> Apply again), AC-7 (failed -> message with no server details, card unchanged; unresolved promise: second press does not call the service again), AC-8 (no applicant names rendered even if extra fields are in a mocked row).
- Service unit tests: rpc names and `{ p_offer }` argument, `'applied'`/`'full'` mapping, `ok:false` on error and exception, new fields mapping.
- Update existing REQ-81 tests for the replaced criteria (no apply button, full offers) as the requirement states.
- AC server rules (race, once per offer, non-recipient refusal, past/inactive/owner) are manual two-account SQL checks after applying the migration, as listed in the requirement.

## 9. Rollout and rollback
- Order: human applies the migration, then the app ships. An app without the migration shows the existing error state on this tab.
- Rollback: revert the app PR; then in SQL: recreate the REQ-81 version of `my_replacement_offers()` (drop and create from migration `20261215000000`), `drop function public.apply_for_replacement_offer(uuid), public.withdraw_replacement_application(uuid), public.replacement_offer_visible_to(uuid, uuid); drop table public.replacement_offer_applications;`. Data lost on rollback: only the applications (places held), which members would have to take again; warn members first if already in use.

## 10. Open questions
None
