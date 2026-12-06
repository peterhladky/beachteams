# Design: REQ-40 Add app users as members when creating a team

Status: draft   Risk: high   Requirement: #40

## 1. Context and goal
In the create-team form the owner searches app users by username (AC-1, AC-2, AC-3, AC-6), picks them into a chosen list (AC-4) and saves them together with the team (AC-5, AC-7, AC-8). Everything that matters for security (who can be found, who can be added, owner and role) is decided on the server; the app only sends user ids. Adding to existing teams, removing and leaving are out of scope.

## 2. Options considered
| Option | Pros | Cons |
|---|---|---|
| A (chosen) | Search through a `security definer` function `search_members` (returns id + username only, confirmed e-mails only); members saved by extending the existing `create_team` function with a list of ids | Two SQL functions; no new table or policy; confirmation filter is possible; owner/role cannot be spoofed |
| B | Search with a plain `select` on `profiles`; insert into `team_members` through a new client INSERT policy | `profiles` cannot see e-mail confirmation (AC "unconfirmed not found" fails); a client write policy on `team_members` is the exact permission hole to avoid; team and members would not be saved atomically |

## 3. Decision
Option A. `profiles` has no confirmation state (it lives in `auth.users`, which clients cannot read), so the search must be a server function. `team_members` keeps default deny for clients; the only write path stays `create_team`, which now also takes `p_member_ids uuid[]`, inserts the owner row from `auth.uid()` and the member rows with the fixed role `player` in the same transaction. The client never sends a role or an owner id.

## 4. App changes
- Screens / routes: no new route. The "Members" section is added to the existing `TeamForm` (`app/src/components/TeamForm.tsx`), below the charge fields and above the save error/button.
- Components, hooks, services:
  - `app/src/components/MemberPicker.tsx` (new): search `TextInput` labelled "Members", suggestion list (each a `Pressable`, role `button`, label = username), chosen list (each row shows username and a remove `Pressable`, role `button`, label "Remove <username>"), "No members found" and friendly search error texts. No fixed heights; works with large text and keyboard (`keyboardShouldPersistTaps="handled"` already on the form's `ScrollView`).
  - `app/src/hooks/useMemberSearch.ts` (new): input is the typed text and the ids to exclude; below 2 trimmed characters it returns idle and makes no call (AC-1); otherwise debounces about 300 ms, calls the service, and ignores answers that belong to an older query (no flicker, no stale suggestions). State: `idle | loading | ready(list) | error`.
  - `app/src/services/teams.ts`: `createTeam(values, memberIds: string[])` (second argument added; always an array, `[]` when none) and `searchMembers(query, excludeIds): Promise<{ ok: true; members: { id: string; username: string }[] } | { ok: false }>`. Both use the lazy `client()` and return result objects, never throw. Components never build queries.
  - `app/src/constants/teamTexts.ts`: add texts ("Members", "Search by username", "No members found", "Could not search right now. You can still save the team.", "Remove").
- State handling:
  - `TeamForm` keeps `members: {id, username}[]` in its own state, separate from `TeamFormValues` and `validateTeam` (members are optional, no validation errors). Tapping a suggestion adds it unless the id is already present (dedupe by id, AC-4), clears the search text, and the hook's exclude list is `members` ids; the owner is excluded by the server.
  - Search loading: small inline indicator; empty: "No members found" (AC-6); error: short friendly message, chosen members and form values untouched, Save still works (AC-6).
  - Save: `createTeam(values, members.map(m => m.id))`; on `ok` the form closes (AC-5); on failure the existing `saveError` path keeps all values and chosen members, and Save retries (AC-8).
  - List (AC-7): `listMyTeams` already counts `team_members(count)`; with member rows the count becomes N + 1 with no change. A member also sees the team through the existing `teams_select_members` policy.
  - Offline: a failed call shows the friendly message; nothing is cached.

## 5. Data and backend (Supabase)
New migration `supabase/migrations/20261206000000_req40_team_members_search.sql` (additive; applied by a human):

```sql
-- 1) Search: username only, confirmed e-mail only, never the caller, at most 10 rows
create function public.search_members(p_query text, p_exclude uuid[] default '{}')
returns table (id uuid, username text)
language plpgsql security definer set search_path = '' stable as $$
declare
  v_uid uuid := (select auth.uid());
  v_q text := trim(coalesce(p_query, ''));
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if char_length(v_q) < 2 then return; end if;
  -- escape LIKE wildcards so "_" and "%" are literal characters
  v_q := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');
  return query
    select p.id, p.username
    from public.profiles p
    join auth.users u on u.id = p.id
    where u.email_confirmed_at is not null
      and p.id <> v_uid
      and not (p.id = any (coalesce(p_exclude, '{}')))
      and p.username ilike '%' || v_q || '%' escape '\'
    order by lower(p.username)
    limit 10;
end $$;
revoke all on function public.search_members(text, uuid[]) from public, anon;
grant execute on function public.search_members(text, uuid[]) to authenticated;

-- 2) create_team with members. New 12-argument function; the old 11-argument one is left untouched.
create function public.create_team(
  p_season text, p_year smallint, p_place text, p_court text, p_weekday smallint,
  p_start_time time, p_end_time time, p_season_start date, p_season_end date,
  p_total_charge numeric, p_charge_per_person numeric, p_member_ids uuid[]
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_uid uuid := (select auth.uid());
  v_ids uuid[];
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  -- distinct, no nulls, never the owner
  select coalesce(array_agg(distinct m), '{}') into v_ids
    from unnest(coalesce(p_member_ids, '{}')) as m where m is not null and m <> v_uid;
  if cardinality(v_ids) > 50 then raise exception 'too many members'; end if;
  -- every id must be a confirmed member with a profile
  if (select count(*) from public.profiles p join auth.users u on u.id = p.id
      where p.id = any (v_ids) and u.email_confirmed_at is not null) <> cardinality(v_ids) then
    raise exception 'unknown member';
  end if;
  insert into public.teams (owner_id, season, year, place, court, weekday, start_time, end_time,
                            season_start, season_end, total_charge, charge_per_person)
    values (v_uid, p_season, p_year, trim(p_place), trim(p_court), p_weekday, p_start_time, p_end_time,
            p_season_start, p_season_end, p_total_charge, p_charge_per_person)
    returning id into v_id;
  insert into public.team_members (team_id, user_id, role) values (v_id, v_uid, 'owner');
  insert into public.team_members (team_id, user_id, role)
    select v_id, m, 'player' from unnest(v_ids) as m;
  return v_id;
end $$;
revoke all on function public.create_team(text, smallint, text, text, smallint, time, time, date, date, numeric, numeric, uuid[]) from public, anon;
grant execute on function public.create_team(text, smallint, text, text, smallint, time, time, date, date, numeric, numeric, uuid[]) to authenticated;
```

- Tables: none new, no column changes. `teams` and `team_members` keep RLS enabled with only the select-for-members policies from REQ-33. Still no insert/update/delete policy for clients: members can only be written by `create_team`, whose owner is `auth.uid()` and whose role is hard-coded.
- RLS/permissions summary: `search_members` and `create_team` are executable by `authenticated` only (not `anon`/`public`); `search_members` exposes only `id` and `username`; e-mail and phone are never selected. An added member sees the team and all its member rows (count) via `is_team_member`, and cannot change anything (no write policy).
- Storage buckets: none. Auth impact: none; only the session and the publishable key are used, no service-role key.
- Migration plan: additive only (two new functions). The 11-argument `create_team` stays so an older installed app keeps working; removing it is a later cleanup once all friends have updated. `on delete cascade` on `user_id` already deletes membership links when an account is deleted, and `team_id` cascade removes them with the team.
- Call shape: `rpc('search_members', { p_query, p_exclude })` and `rpc('create_team', { ...existing params, p_member_ids })`. PostgREST picks the overload by argument names, so the 11- and 12-argument versions do not collide.

## 6. Dependencies and permissions
- New packages: none.
- New app permissions: none (no contacts, location, camera or microphone).

## 7. Threats and mitigations
- Broken access control: members can only be written by `create_team` (owner from `auth.uid()`, role fixed, anonymous rejected); nobody can add members to a team they do not own because there is no function or policy that touches an existing team; no client write policies.
- Spoofed ids / privilege: the owner id is removed from the list on the server; every id must be a confirmed profile or the whole call fails and nothing is saved; list is deduplicated and capped at 50 (about the whole community) as a technical safeguard against abusive payloads, not a product limit.
- Information disclosure: `search_members` returns username and id only; unconfirmed accounts are hidden; the function is `security definer` with fixed `search_path` and not callable by `anon`. Any logged-in member can enumerate usernames by searching, which is accepted because usernames are already readable by all members (REQ-5). The user id is a random uuid and is not shown in the UI.
- Abuse/harassment: an owner can add anyone without consent and members cannot leave (accepted by the owner in #40, follow-ups #46/#47 cover removal). The added person only gains read access to team details.
- Injection: parameterized RPC only; LIKE wildcards in the query are escaped so `%` or `_` cannot widen the search.
- Denial of service: debounce, 2-character minimum and `limit 10` on the client and server; at most about 50 users.
- Secrets/logging: no secrets added; dev logging stays limited to error code and message, never the typed query or usernames.

## 8. Test strategy hints (for the Test Designer)
- Screen tests of `TeamForm` with a mocked `services/teams` (`searchMembers`, `createTeam`), mocked `expo-router` and the existing datetimepicker mock; use fake timers for the debounce:
  - AC-1: "Members" field exists; with 0 or 1 typed characters (also whitespace only) `searchMembers` is not called and nothing is listed.
  - AC-2: 2+ characters call the service with the typed text; suggestions show the username only; at most 10 shown; case-insensitivity is server-side (not testable in jest, covered by the manual two-account check).
  - AC-3: the call receives the ids of already chosen members as `excludeIds`; a result that contains an already chosen id is not shown (client also filters defensively). Owner exclusion is server-side.
  - AC-4: tap suggestion adds it, clears the field, remove control removes it, adding the same person twice is impossible.
  - AC-5: `createTeam` called once with the form values and exactly the chosen ids (`[]` when none, never the own id); form closes via `router.back()`. This replaces the REQ-33 AC-5 check of the save call arguments.
  - AC-6: empty result shows "no members found"; failed search shows a short message without technical details, chosen members and other values are kept, Save still calls `createTeam`.
  - AC-8: `createTeam` failure keeps values and chosen members; pressing Save again retries.
  - AC-7: screen test of My Teams showing `players` from the service (existing behaviour: N + 1 comes from the member count the service returns).
- Unit tests for `services/teams.ts` with a mocked Supabase client: `searchMembers` maps rows to `{id, username}` and returns `ok:false` on error or thrown exception; `createTeam` sends `p_member_ids` and no owner or role value.
- Not automatable: all server rules (confirmed-only search, ownership, role, atomic save) and the keyboard/large-text check; they are manual checks in the requirement. The human reviews the SQL before applying.

## 9. Rollout and rollback
Order: (1) human reviews and applies the migration in Supabase, (2) merge and ship the app. If the app ships first, search shows the friendly error and saving with members fails with the normal save error (teams can only be saved after the migration).
Rollback: revert the app PR (the old app keeps using the untouched 11-argument `create_team`); optionally `drop function public.search_members(text, uuid[]); drop function public.create_team(text, smallint, text, text, smallint, time, time, date, date, numeric, numeric, uuid[]);`. Dropping functions deletes no data. Member rows created meanwhile stay in `team_members`; those players would keep seeing their team. To undo them: `delete from public.team_members where role = 'player';` (only if the owner wants it, this removes every added member).

## 10. Open questions
None
