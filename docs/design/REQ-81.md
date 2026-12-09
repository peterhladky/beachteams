# Design: REQ-81 Show replacement offers on My replacements for selected players

Status: draft   Risk: high   Requirement: #81

## 1. Context and goal
The My replacements tab (a placeholder today) lists the offers meant for the logged-in member (AC-1, AC-2), never those of the member's own teams (AC-3), with place, date, times, charge and the team's players, replacement-needed players marked (AC-4). Today or later only, soonest first (AC-5), names only (AC-6), loading/empty/error states (AC-7), reload on every open and read-only (AC-8). REQ-80 tables are RLS-protected for creator/owner only; that is NOT widened.

## 2. Options considered
| Option | Pros | Cons |
|---|---|---|
| A (chosen) One `security definer` read function `my_replacement_offers()` that applies the visibility rule and returns offers with their players; no policy change | The access rule lives in one place on the server (AC-1/2/3/6); existing RLS on the three tables stays untouched; one round trip; same pattern as `my_plays` / `play_player_names` | The player list is returned as JSON inside each row |
| B Add new `select` policies on offers/players/recipients/teams/team_members for recipients | Plain table reads | Widens RLS on `teams`, `team_members`, `team_external_players` (exposes contacts-adjacent data, recursion risk); hard to guarantee names-only (AC-6) |

## 3. Decision
Option A. No new table, no new package, no new permission. The function derives everything from `auth.uid()`; the client sends no parameters, so a caller cannot ask for another member's view.

Team name: the `teams` table has no name column. The app identifies a team by its season label and place (`formatSeason`, e.g. "S/26", plus the owner-first player list). The card therefore shows "Team S/26" as the team name and the location `place/court` separately. If the owner wants a real team name, that is a separate requirement; please confirm at G2.

## 4. App changes
- Route `app/src/app/(tabs)/my-replacements.tsx`: stays thin, renders `<MyReplacementsScreen />` (replaces `PlaceholderScreen`; the screen keeps the title "My replacements").
- `app/src/components/MyReplacementsScreen.tsx`: `ScrollView`/`FlatList` of offer cards; loading `ActivityIndicator` (with accessibility label), empty text "No replacement offers for you right now.", error text (friendly, no server details) with `Try again` button (`accessibilityRole="button"`, label). No apply button, no `RefreshControl`.
- `app/src/components/ReplacementOfferCard.tsx`: team name, `place/court`, play date, `HH:MM - HH:MM` (`formatTimeRange`), charge as "<amount> EUR" or "No charge", player list (owner first, external by name). A player who needs a replacement gets a visible mark (text "Needs replacement" badge, not colour only) which is the readable text for screen readers; card has a combined `accessibilityLabel` summary where sensible. Long text wraps (`flexShrink`), dynamic text size.
- `app/src/hooks/useMyReplacementOffers.ts`: state `loading | error | ready(offers)`; loads on every screen focus using `useFocusEffect` from `expo-router` (AC-8: leaving and returning reloads); latest-request guard like `usePlayPlayers`; `retry` sets loading and reloads. A reload on refocus keeps the old list visible until the new one arrives (no flicker) but shows loading on first open.
- `app/src/services/replacementOffers.ts` (extend): `listMyReplacementOffers(): Promise<{ ok: true; offers: MyOffer[] } | { ok: false }>`; calls `rpc('my_replacement_offers')`, maps snake_case rows, dev-only error logging as existing functions; never returns server messages.
- `app/src/constants/offerTexts.ts` (extend): empty text, error text, "Try again", "No charge", "Needs replacement", "Owner".
- Formatting of the date uses a small helper in `app/src/lib/teamFormat.ts`-style (pure, unit-tested). The play date is a `YYYY-MM-DD` string; format without time-zone conversion (use `dateFromIso`).
- Offline: no offline mode (SPEC); a failed call is the error state.

## 5. Data and backend (Supabase)
Migration `supabase/migrations/20261215000000_req81_my_replacement_offers.sql` (additive: one function, no table, no policy change; applied by a human).

```sql
create function public.my_replacement_offers()
returns table (
  offer_id uuid, play_date date, charge numeric,
  season text, year smallint, place text, court text,
  start_time time, end_time time,
  players jsonb   -- [{ "name": text, "is_owner": bool, "is_external": bool, "needs_replacement": bool }, ...]
)
language plpgsql security definer set search_path = '' stable as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  -- caller must be a confirmed member with a profile
  if not exists (select 1 from public.profiles p join auth.users u on u.id = p.id
                 where p.id = v_uid and u.email_confirmed_at is not null) then
    return;
  end if;
  return query
    select o.id, o.play_date, o.charge, t.season, t.year, t.place, t.court, t.start_time, t.end_time,
           (select coalesce(jsonb_agg(jsonb_build_object(
                     'name', n.name, 'is_owner', n.is_owner, 'is_external', n.is_external,
                     'needs_replacement', n.needs) order by n.is_owner desc, n.is_external, lower(n.name)), '[]'::jsonb)
            from ( select p.username as name, (tm.role = 'owner') as is_owner, false as is_external,
                          exists (select 1 from public.replacement_offer_players rp
                                  where rp.offer_id = o.id and rp.user_id = tm.user_id) as needs
                   from public.team_members tm join public.profiles p on p.id = tm.user_id
                   where tm.team_id = o.team_id
                   union all
                   select e.name, false, true,
                          exists (select 1 from public.replacement_offer_players rp
                                  where rp.offer_id = o.id and rp.external_id = e.id)
                   from public.team_external_players e where e.team_id = o.team_id ) n) as players
    from public.replacement_offers o
    join public.teams t on t.id = o.team_id
    where t.active
      and o.play_date >= (now() at time zone 'Europe/Bratislava')::date          -- AC-5
      and t.owner_id <> v_uid                                                     -- AC-3
      and not exists (select 1 from public.team_members m where m.team_id = o.team_id and m.user_id = v_uid)  -- AC-3
      and (not exists (select 1 from public.replacement_offer_recipients r where r.offer_id = o.id)          -- AC-1
           or exists (select 1 from public.replacement_offer_recipients r
                      where r.offer_id = o.id and r.user_id = v_uid))                                      -- AC-2
    order by o.play_date, t.start_time, t.place, o.created_at;
end $$;
revoke all on function public.my_replacement_offers() from public, anon;
grant execute on function public.my_replacement_offers() to authenticated;
```
- Contact data: the function reads only `profiles.username`, `team_external_players.name` and offer/team schedule columns. It never touches `team_external_contacts`, e-mail or `auth.users` columns other than the confirmation check (AC-6). The app never requests contact data.
- Row Level Security: no new table. Existing policies stay: the three offer tables remain selectable only by creator/team owner, so direct table reads by recipients still return nothing; the only new read path is this function, filtered by `auth.uid()` inside it. Anonymous: `revoke ... from public, anon`, and the function raises for no session.
- Storage buckets: none. Auth impact: none.
- Migration plan: additive and reversible (`drop function public.my_replacement_offers();`). Developer: verify column names of `profiles` (`username`) and `team_members.role` against the existing migrations; the sketch follows REQ-80/REQ-73.
- Size: expected well under 300 changed lines in one PR (one function, one screen, one card, one hook, service function, texts).

## 6. Dependencies and permissions
- New packages: none (`useFocusEffect` is part of `expo-router`, already installed). New app permissions: none.

## 7. Threats and mitigations
- Broken access control: visibility is decided in SQL from `auth.uid()`; no client parameters; chosen-recipient offers are returned only to listed recipients; teammates and the owner are excluded; inactive teams and past plays excluded. A member who is later added to the team stops seeing its offers (membership check at read time).
- Information disclosure: names of team players (incl. external) go to the intended recipients only, as accepted in the requirement; the function returns names and flags only, never e-mail, WhatsApp, ids of contacts or user ids. An unconfirmed account gets nothing. The existing RLS on the tables is not widened, so nothing else leaks.
- Offers with no recipients reach every confirmed member (owner decision); the player names are therefore visible to up to ~50 community members. This is the accepted trade-off.
- Injection/tampering: no parameters, no dynamic SQL, read-only (`stable`).
- Abuse/DoS: output bounded by community size (offers x players); no loops over user input.
- Secrets: only the publishable key via `getSupabase()`; no service role.
- Time zone: "today" is judged on the server in Europe/Bratislava, the same rule as REQ-80.
- Error handling: no server message is shown or logged outside `__DEV__`.

## 8. Test strategy hints (for the Test Designer)
- Mock `../services/replacementOffers` (`listMyReplacementOffers`) and, as in earlier tests, the Supabase client is never used. Render `MyReplacementsScreen` directly (and via the tab for AC-8; mock `useFocusEffect` behaviour or re-mount/navigate away and back).
- Screen tests: AC-4 (all fields, "No charge" when charge is null, owner first, external by name, mark with text "Needs replacement" reachable by `getByText`/accessibility label), AC-5 order as returned by the service (client must not re-order incorrectly; optionally defensive date filter), AC-6 (no e-mail/WhatsApp text rendered even if extra fields are present in a mocked row; service called with no parameters), AC-7 (loading indicator; empty text exact; error without server details + `Try again` presses and reloads), AC-8 (reload on second focus; no apply button; no `RefreshControl`).
- Service unit test: row mapping from snake_case; `ok:false` on error and on thrown exception; rpc name `my_replacement_offers` called without arguments.
- Update REQ-6 AC-3/AC-5 test for My replacements (replaced criteria in the requirement): the tab still shows its name; mock the service in that test.
- AC-1/2/3/5/6 server rules are manual SQL/two-account checks by the owner after applying the migration (listed in the requirement). Pure unit test for date formatting helper.

## 9. Rollout and rollback
- Order: human applies the migration, then the app ships. An app without the migration shows the friendly error state on this tab only.
- Rollback: revert the app PR, then `drop function public.my_replacement_offers();`. No data is created or changed by this requirement, so nothing is lost.

## 10. Open questions
None
