# Design: REQ-1 Show upcoming plays list reachable from home screen

Status: draft   Risk: medium   Requirement: #1

## 1. Context and goal
A member opens a read-only list of plays starting within the next 21 days (max 50, earliest first) from the home screen. There is no login; the organiser maintains plays in the Supabase dashboard. Covers AC-1 to AC-10.

## 2. Options considered
| Option | Pros | Cons |
|---|---|---|
| A (chosen) | New `plays` table, read-only for anon via RLS; app queries it through a small service module. No new packages. | Anyone with the public anon key can read plays (accepted: plays hold no personal data). |
| B | Hard-coded or JSON-file plays shipped in the app | Needs an app update per change; organiser cannot use the dashboard. Rejected. |

## 3. Decision
Option A. One table, one service function, one hook, one screen (`/plays`), and a link on the home screen. The time window, order and limit are applied in the database query; the service also re-checks window, order and limit defensively so the logic is easy to unit-test and cannot show past plays if the query is wrong.

## 4. App changes
- Screens / routes / navigation:
  - `app/src/app/plays.tsx` (new, thin route) renders `PlaysScreen`; the Stack gives it the title "Upcoming plays".
  - `app/src/app/index.tsx` gets a link/button "Upcoming plays" (`accessibilityRole="link"` or `"button"`, `accessibilityLabel="Upcoming plays"`) that navigates to `/plays` via `expo-router` `Link`/`router.push`.
- Components, hooks, services:
  - `app/src/services/plays.ts`: `fetchUpcomingPlays(now = new Date()): Promise<Play[]>`. Uses `getSupabase().from('plays').select('id,starts_at,length_minutes,venue,court')`, `.gt('starts_at', now)`, `.lte('starts_at', now + 21 days)`, `.order('starts_at', { ascending: true })`, `.limit(50)`. Throws on a Supabase `error`. Afterwards filters (start > now and <= now + 21 days), sorts ascending and slices to 50.
  - `app/src/hooks/useUpcomingPlays.ts`: state `loading | error | ready(plays)` plus `retry()`; sets loading again on retry.
  - `app/src/components/PlaysScreen.tsx` (and small `PlayItem.tsx`): the UI. Long lists use `FlatList`.
  - `Play` type: `{ id: string; startsAt: Date; lengthMinutes: number; venue: string; court: string | null }`.
- State handling:
  - Loading: `ActivityIndicator` (label "Loading plays") only; no list, empty text or error text (AC-8).
  - Empty: text "No plays planned yet." (AC-6).
  - Error (incl. no network, since a failed fetch is the same as offline): text "Could not load your plays" and a button "Try again" (role button, label "Try again") that reloads; success shows the list (AC-7). No offline cache.
  - Each item shows date and time via `toLocaleDateString` / `toLocaleTimeString` (phone local time zone), `"{n} min"`, venue, and `Court {court}` only when court is non-null and non-blank (AC-1, AC-5). No add/edit/delete controls (AC-10).
  - Text uses default scalable fonts (no `allowFontScaling={false}`).

## 5. Data and backend (Supabase)
- Tables / columns (SQL sketch), migration `supabase/migrations/<timestamp>_create_plays.sql`:
```sql
create table public.plays (
  id uuid primary key default gen_random_uuid(),
  starts_at timestamptz not null,
  length_minutes integer not null check (length_minutes > 0),
  venue text not null check (char_length(venue) between 1 and 200),
  court text null check (court is null or char_length(court) <= 20),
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
```
- Row Level Security policies:
  - select: anon and authenticated, all rows (plays are non-personal and public to app users).
  - insert/update/delete: nobody via the API (no policy, plus revoked grants). The organiser edits rows in the Supabase dashboard (which uses a privileged role and bypasses RLS); no service key is used anywhere in the repo.
- Storage buckets, auth impact: none. No login is introduced; the app uses only the anon key.
- Migration plan: purely additive (new table). A human applies it. Reversible with `drop table public.plays;` (rollback note only, not shipped as a migration).

## 6. Dependencies and permissions
- New packages: none (`@supabase/supabase-js`, `expo-router` already installed; Expo ~58).
- New app permissions: none.

## 7. Threats and mitigations
- Broken access control / tampering: anon could try to write; blocked by RLS default deny and revoked grants (AC-10 at backend level).
- Information disclosure: table holds no personal data; the anon key is public by design. Organiser must not put names or personal details in `venue`/`court` (note in PR description).
- Denial of service / cost: query is bounded (`limit 50`, indexed `starts_at`); no polling, fetch only on screen open and on retry.
- Secrets: only the `EXPO_PUBLIC_*` anon key is used; nothing new.
- Rendering: text is rendered as plain React Native `Text`, no HTML/injection surface.

## 8. Test strategy hints (for the Test Designer)
- Mock `getSupabase()` from `app/src/lib/supabase` (a chainable query builder with `select/gt/lte/order/limit` resolving to `{ data, error }`), and `expo-router` for navigation. Use jest fake timers / a fixed `now` for the 21-day window.
- Screen tests (`@testing-library/react-native`): AC-1 (date/time/"90 min"/venue/court), AC-5 (no "null"/"undefined"/empty court text), AC-6, AC-7 (error then retry success), AC-8 (loading indicator only), AC-9 (home entry navigates to plays), AC-10 (no add/edit/delete controls).
- Service unit tests: AC-2 (past, started and >21 days plays excluded, even if the mock returns them), AC-3 (ordering), AC-4 (51+ rows give the 50 earliest), error thrown on Supabase error.
- Time zone: format with the device locale; tests should compare against the same formatting functions or pin `TZ` rather than hard-code strings.

## 9. Rollout and rollback
- Ship: human applies the migration to Supabase first, then merges the app PR. Organiser adds plays in the dashboard.
- Rollback: revert the app PR (the list entry disappears). The table can stay (harmless, unused) or be dropped with `drop table public.plays;`, which deletes the organiser-entered plays; export them from the dashboard first if wanted.

## 10. Open questions
None
