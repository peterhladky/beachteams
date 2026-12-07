# Design: REQ-46 Add app users as members to an existing owned team

Status: draft   Risk: high   Requirement: #46

## 1. Context and goal
The owner of a team adds app users to it from Manage Teams (AC-1), using the username search from REQ-40 (AC-2..AC-4), saves the chosen people (AC-5, AC-6), and sees friendly errors that keep the chosen list (AC-7, AC-8). Only the owner may do this, enforced on the server (AC-9). Membership decides who can see a team, hence risk high.

## 2. Options considered
| Option | Pros | Cons |
|---|---|---|
| A (chosen) | Two new owner-only `security definer` functions (`search_team_candidates`, `add_team_members`); no table or policy change; same pattern as REQ-40/58 | Search logic is similar to `search_members` (small SQL duplication) |
| B | Reuse `search_members` and pass existing member ids as `p_exclude` | Client does not know member ids (`team_players` returns usernames only); would need to expose ids; exclusion would not be a server rule |
| C | Add an INSERT policy on `team_members` for owners | Client could choose `role`/`user_id` freely; weaker than a function; violates "request carries only team and people" |

## 3. Decision
Option A. A new RPC searches candidates for one team, excluding the owner and existing members on the server. A second RPC inserts the chosen people as role `player`. The owner is always taken from `auth.uid()`, the role is fixed in SQL. The UI reuses `MemberPicker` and `useMemberSearch` with an optional team id, so the same search UX applies.

## 4. App changes
- Routes: new `app/src/app/add-members.tsx` (thin, renders `AddMembersScreen`), reads `id` via `useLocalSearchParams`. Registered like `edit-team` in `_layout.tsx` if that file lists stack screens.
- `ManageTeamsScreen.tsx`: add a button per team row "Add members" (label includes season and place, role button) that does `router.push({ pathname: '/add-members', params: { id } })`. The list is already owner-only (`listOwnedTeams`), so AC-9 UI part holds; the server still enforces.
- `components/AddMembersScreen.tsx`: title, `MemberPicker`, Save button (disabled and `accessibilityState.disabled` when nobody is chosen), save error text (`role=alert`). Uses `SafeAreaView`, `KeyboardAvoidingView`/`ScrollView` with `keyboardShouldPersistTaps="handled"`.
- `hooks/useAddMembers.ts`: holds `members: Member[]` (de-duplicated by id), `add`, `remove`, `save`, `saving`, `saveError`; `busy` ref prevents double submit; on success `router.back()`; on failure keeps the list and a later Save retries (AC-8). Unmount guard like `useEditTeam`.
- `hooks/useMemberSearch.ts`: add optional third parameter `teamId?: string`; when set it calls `searchTeamCandidates(teamId, query, exclude)`. Rules unchanged: trimmed length >= 2, 300 ms debounce, max 10, stale answers ignored. The picker's own exclude list (already chosen) is passed as before (AC-3). `MemberPicker` gets an optional `teamId` prop passed through.
- `services/teams.ts`: `searchTeamCandidates(teamId, query, excludeIds)` -> `rpc('search_team_candidates', { p_team, p_query, p_exclude })` returning `Member[]` (id, username only); `addTeamMembers(teamId, memberIds)` -> `rpc('add_team_members', { p_team, p_member_ids })` returning `{ ok: true } | { ok: false }`. Both catch exceptions and never expose technical details. The request carries only team and ids (AC-5).
- `constants/teamTexts.ts`: new texts (add members button, screen title, save, save error). Reuse existing `members.*` texts for search/none/error.
- My Teams count (AC-5): `useMyTeams` reloads on focus (verify during implementation); if it does not, make it refetch on focus so the player count is updated after `router.back()`.
- States: loading = "Searching..." hint (existing) and saving state on the button; empty = "No members found"; error = friendly search error (list kept, Save still possible) and friendly save error; offline = same as error (no technical text).

## 5. Data and backend (Supabase)
No new table, no column change, no policy change. `teams` and `team_members` keep RLS with select-for-members only; there is still no insert/update/delete policy for clients. New migration `supabase/migrations/20261211000000_req46_add_team_members.sql`:

```sql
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
  v_q := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');
  return query
    select p.id, p.username
    from public.profiles p join auth.users u on u.id = p.id
    where u.email_confirmed_at is not null
      and p.id <> v_uid
      and not (p.id = any (coalesce(p_exclude, '{}')))
      and not exists (select 1 from public.team_members m where m.team_id = p_team and m.user_id = p.id)
      and p.username ilike '%' || v_q || '%' escape '\'
    order by lower(p.username)
    limit 10;
end $$;

create function public.add_team_members(p_team uuid, p_member_ids uuid[])
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_ids uuid[];
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not public.is_team_owner(p_team) then raise exception 'not found or not owner'; end if;
  select coalesce(array_agg(distinct m), '{}') into v_ids
    from unnest(coalesce(p_member_ids, '{}')) as m where m is not null and m <> v_uid;
  if cardinality(v_ids) = 0 then raise exception 'no members'; end if;
  if cardinality(v_ids) > 50 then raise exception 'too many members'; end if;
  if (select count(*) from public.profiles p join auth.users u on u.id = p.id
      where p.id = any (v_ids) and u.email_confirmed_at is not null) <> cardinality(v_ids) then
    raise exception 'unknown member';
  end if;
  insert into public.team_members (team_id, user_id, role)
    select p_team, m, 'player' from unnest(v_ids) as m
    on conflict (team_id, user_id) do nothing;   -- already a member (e.g. double tap/race): no change, no role change
end $$;

-- for both: revoke all ... from public, anon; grant execute ... to authenticated;
-- Rollback: drop function public.add_team_members(uuid, uuid[]);
--           drop function public.search_team_candidates(uuid, text, uuid[]);
```

- Who can do what: `select` on `team_members`/`teams` unchanged (members only). Insert into `team_members` only through `add_team_members`, which requires `is_team_owner(p_team)` (owner from `auth.uid()`), fixes role `player`, never touches existing rows (`do nothing`, so an owner row can never be downgraded). Search is owner-only and returns id + username only (never e-mail/phone).
- Same generic error for "not owner" and "no such team" (no team enumeration). Inactive teams are allowed (assumption confirmed in the issue).
- Account removal: existing `on delete cascade` on `team_members` covers it. Added members are not notified (no notification code).
- Migration: additive, reversible (drop two functions); applied by a human after review.
- The 50-member cap per request mirrors `create_team`; no new team-size limit is introduced (out of scope).

## 6. Dependencies and permissions
- New packages: none.
- New app permissions: none.

## 7. Threats and mitigations
- Broken access control: non-owner adds members or searches against a foreign team -> both functions check `is_team_owner(p_team)` server-side; owner id never comes from the client; role fixed in SQL; no client write policy.
- Privilege escalation: request cannot carry role/owner; `on conflict do nothing` prevents changing an existing row.
- Data exposure: search returns username only, confirmed users only, max 10; excludes owner and members server-side; generic errors; no e-mail/phone; the search is limited to authenticated users.
- Abuse/spam: an owner could add any confirmed user without consent (accepted by the requirement: no confirmation, no notification); cap of 50 per call; removal comes with #47. Noted for the owner as the main residual risk.
- Injection: parameters are typed RPC arguments; LIKE wildcards escaped; `search_path = ''`, schema-qualified names.
- Secrets: no service-role key; only the publishable key in the client.

## 8. Test strategy hints (for the Test Designer)
Mock `getSupabase().rpc` (or `services/teams`) and `expo-router`.
- Screen tests: AC-1 (Manage Teams row has the add button navigating to `/add-members` with the team id), AC-2 (no rpc call under 2 trimmed chars; call with trimmed text at 2+; at most 10 shown; only usernames rendered), AC-3 (already chosen not suggested; exclude list carries chosen ids), AC-4 (tap adds and clears the field; remove works and the person can be chosen again; no duplicates), AC-5 (rpc `add_team_members` called with exactly `{ p_team, p_member_ids }`, screen closes via `router.back`), AC-6 (Save disabled, no call), AC-7 (empty message; search error message with no technical text, list kept, Save works), AC-8 (save error friendly, list kept, second Save retries), AC-9 UI part (button only for owned teams: Manage Teams only lists owned teams).
- AC-5 "My Teams shows increased count": test that My Teams refetches on focus (unit/screen with mocked service).
- AC-9 server part and "excluded by server" are manual (migration review), as stated in the issue.

## 9. Rollout and rollback
Order: human reviews and applies the migration first, then the app PR is merged (an app without the functions would only show friendly errors). Rollback: revert the app PR and drop the two functions (see the migration comment). Data: members already added stay in `team_members` (that is legitimate data); removing them is #47. Older installed apps are unaffected (new functions only).

## 10. Open questions
None
