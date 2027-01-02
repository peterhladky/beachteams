# Design: REQ-86 Register a phone for push notifications

Status: draft   Risk: high   Requirement: #86

## 1. Context and goal
Once a member is in the main screens, the app asks the system for notification permission (once), and if granted stores this phone's Expo push token for that member (AC-1..AC-5, AC-8, AC-9). Log-out first removes this phone's token, without ever blocking log-out (AC-6, AC-7). Nothing is sent yet.

## 2. Options considered
| Option | Pros | Cons |
|---|---|---|
| A (chosen) Table `push_tokens` with `token` as primary key; write through one `security definer` function, delete through RLS | One row per phone by construction (AC-3); token moves to the new member on a shared phone (AC-8); no client insert/update policy to abuse | One small SQL function |
| B Table with `(user_id, token)` key and plain insert/delete policies | No function | Old member's row stays on a shared phone, so the previous member would still get pushes meant for this phone (breaks AC-8); a client could also register any token for itself without cleanup |

## 3. Decision
Option A. Expo push tokens (`ExponentPushToken[...]`) are used, because the later sender can call Expo's free push service; no own server, no Firebase code in the app. Permission is requested only when the system status is "undetermined"; a refusal therefore is never asked again (AC-5) and the system's own state is the memory, so nothing extra is stored on the phone.

## 4. App changes
- Screens / routes / navigation: none new. The hook is mounted in `app/src/app/(tabs)/_layout.tsx` (one line), so it runs when the main screens are reached after log-in or app open (AC-1).
- Components, hooks, services:
  - `app/src/services/pushTokens.ts` (new): `registerThisPhone(): Promise<void>` and `removeThisPhone(): Promise<void>`. Both never throw.
  - `app/src/hooks/usePushRegistration.ts` (new): effect keyed on `session.user.id`; calls `registerThisPhone()` once per user id per app run.
  - `app/src/components/LogoutButton.tsx`: on confirm, `await removeThisPhone()` (bounded by a ~3 s timeout via `Promise.race`, errors swallowed) and then `signOut()`. Token removal needs the still-valid session, hence it goes first.
- Flow of `registerThisPhone`:
  1. `Notifications.getPermissionsAsync()`. If status is `undetermined` (iOS: `ios.status` NOT_DETERMINED), on Android first `setNotificationChannelAsync('default', ...)` (required on Android 13+ for the prompt to appear), then `requestPermissionsAsync()`. If status is `denied`: return silently (AC-4, AC-5).
  2. If not granted: return. Otherwise `getExpoPushTokenAsync({ projectId })`, with `projectId` from `expo-constants` (`Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId`). If no projectId or the call rejects (simulator, offline, Expo Go on Android): return silently (AC-9).
  3. `supabase.rpc('register_push_token', { p_token })`; errors swallowed (retried at next app start, per NFR).
- State handling: no UI at all, so no loading/empty/error states; failures are silent by requirement. In `__DEV__` only, log the error code/message, never the token (same pattern as `auth.ts`).
- Supabase access stays in the service module through `getSupabase()` (lazy `require`, like `auth.ts`).

## 5. Data and backend (Supabase)
- Tables / columns (SQL sketch, migration `supabase/migrations/2026122xxxxxxx_req86_push_tokens.sql`):
```sql
create table public.push_tokens (
  token      text primary key check (char_length(token) between 10 and 200),
  user_id    uuid not null references auth.users(id) on delete cascade,
  updated_at timestamptz not null default now()
);
create index push_tokens_user_id_idx on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;

create policy push_tokens_select_own on public.push_tokens
  for select to authenticated using (user_id = (select auth.uid()));
create policy push_tokens_delete_own on public.push_tokens
  for delete to authenticated using (user_id = (select auth.uid()));
-- no insert/update policy: default deny; writes only through the function below
revoke all on public.push_tokens from anon, public;
grant select, delete on public.push_tokens to authenticated;

create function public.register_push_token(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if p_token is null or p_token !~ '^Expo(nent)?PushToken\[.+\]$' then
    raise exception 'invalid token';
  end if;
  insert into public.push_tokens (token, user_id) values (p_token, v_uid)
  on conflict (token) do update set user_id = excluded.user_id, updated_at = now();
end $$;
revoke all on function public.register_push_token(text) from public, anon;
grant execute on function public.register_push_token(text) to authenticated;
```
- RLS: anon: nothing. authenticated: select and delete only rows with `user_id = auth.uid()`; insert/update only via `register_push_token`, which always writes `auth.uid()` as owner (a member cannot register a token for someone else). The later sender will read tokens with a server-side secret outside this app (a later requirement), never with the client key.
- Removal on log-out: `delete from push_tokens where token = <this phone>` through the client (RLS limits it to own rows). Account removal: `on delete cascade` from `auth.users`.
- Storage / auth impact: none. Migration is additive and is applied by a human.

## 6. Dependencies and permissions
- New packages: `expo-notifications` (Expo-maintained, SDK 58 compatible via `npx expo install`; native code, so a development build is needed; on Android, remote push does not work in Expo Go since SDK 53). `expo-constants` is already installed. No `expo-device` (a failing token call already covers simulators).
- `app/app.json`: add `"expo-notifications"` to `plugins` (developer change; needs a new build). Android push delivery also needs FCM credentials uploaded to EAS, and a real EAS `projectId` in the config (`extra.eas.projectId`); both are human setup steps, not code.
- New app permissions: notifications (iOS system prompt; Android 13+ `POST_NOTIFICATIONS`), explicitly demanded by the requirement. No others.

## 7. Threats and mitigations
- Information disclosure: tokens are identifiers of a phone. RLS select only own rows; never rendered, never logged (dev logs show error codes only).
- Tampering / broken access control: no client insert/update policy; the function fixes the owner to `auth.uid()` and validates the token format; function has `search_path = ''` and is not executable by anon.
- Token takeover on shared phones: a token row moves to the member who logs in last (AC-8); log-out deletes it. Someone who knew another phone's token could claim it for themselves, which would only divert their own future pushes, and tokens are unreadable to others, so this is accepted.
- Abuse: a member could register many fake tokens (each matching the format); bounded by the 50-member community; accepted. Rate limiting not needed.
- Stale tokens after a failed removal (offline log-out): remain until the next member logs in on that phone (moved) or the member logs in again; the later sender should delete tokens Expo reports as `DeviceNotRegistered`. Called out for the sender requirements.

## 8. Test strategy hints (for the Test Designer)
- Unit tests for `pushTokens.ts` with `expo-notifications`, `expo-constants` and the Supabase client mocked: AC-1 (request only when undetermined), AC-2 (rpc called with token), AC-3 (second run calls the idempotent rpc, no insert; rpc is mocked), AC-4/AC-5 (denied: no request, no token call, no rpc), AC-9 (token call rejects: no rpc, no throw), AC-8 (rpc only, owner comes from the session server-side; assert no `user_id` is sent).
- Screen/component test for `LogoutButton` with `services/pushTokens` and `services/auth` mocked: AC-6 (delete is called before `signOut`), AC-7 (removal rejects or hangs: `signOut` still called; use fake timers for the timeout).
- Hook test for `usePushRegistration`: runs once per user id, not when logged out.
- SQL/RLS behaviour is not testable in jest; it is covered by the manual checks and the reviewer reading the migration.

## 9. Rollout and rollback
- Order (changed by the owner on 2027-01-02; replaces the development build named in section 6):
  1. Before merge, in Expo Go: log-in, the main screens and log-out still work. `expo-notifications` and the EAS project ID are in the PR, so the permission question may appear; receiving push is not expected there.
  2. Merge the code PR, then apply the migration.
  3. Build for TestFlight with `"expo-notifications"` in `plugins` and an Apple push key (`SETUP.md` section 9), and send one manual test message. The senders (#149-#151) then need only a server change. FCM only when somebody uses Android.
- For the sender design (#149-#151): send from the server only; delete a token when Expo reports `DeviceNotRegistered`; never notify the member who caused the event; also revoke insert and update on `push_tokens` from `authenticated` (security review of PR #153).
- Rollback: revert the app PR (old builds simply never call the function). Database: `drop function public.register_push_token(text); drop table public.push_tokens;`. Data lost is only tokens, which are re-registered at the next app start of a newer build; nothing else depends on them until the sender requirements ship.

## 10. Open questions
None
