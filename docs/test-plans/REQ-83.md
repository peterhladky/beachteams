# Test plan REQ-83
## Public surface the Developer must provide
- `app/src/services/plays.ts` exports `listPlayReplacements(teamId: string, date: string): Promise<{ ok: true; names: string[] } | { ok: false }>`. It calls `getSupabase().rpc('play_replacements', { p_team: teamId, p_play_date: date })` (`date` is `YYYY-MM-DD`), maps rows `{ name }` to `names` (nothing else is taken from a row), `null` data gives `[]`, `{ error }` or a thrown error gives `{ ok: false }`. No `from(...)` query.
- `PlayPlayersModal` (opened from the Play calendar) loads the replacements of `teamId` + `date` in parallel with the players.
- Rendering, after all team players, one entry per name: a text exactly `(R)` immediately followed (in reading order) by a separate text with exactly the display name. The `(R)` text has `accessibilityLabel="replacement"`. No other text (no e-mail, contact, charge, "replaced", count such as "x of N", or word "place(s)") is rendered for replacements.
- On failure of replacements only: a text matching `/could not load the replacements/i` (design: "Could not load the replacements. Please try again."); no server error text; team players stay; `Close` works. The team-player error text must not match this pattern.
- Migration in `supabase/migrations/` (exactly one file) defining `public.play_replacements(p_team uuid, p_play_date date)`: `security definer`, `set search_path = ''`, `returns table (name text)`, guard `public.is_team_member(p_team)`, `revoke all ... from public, anon`, `grant execute ... to authenticated`, reads `replacement_offer_applications`, no `create policy`, no `alter table`.
## Mapping
| AC | Test file | Test name | Type |
|---|---|---|---|
| AC-1 | req-83/replacementsInPopup.test.tsx | AC-1: each member holding a place is listed with "(R)" ... after the team players | screen |
| AC-1 | req-83/replacementsInPopup.test.tsx | AC-1: only the replacements of the opened play (its date) are listed | screen |
| AC-1 | req-83/playReplacementsService.test.ts | AC-1: listPlayReplacements calls play_replacements ... returns the names | unit |
| AC-2 | req-83/replacementsInPopup.test.tsx | AC-2: no one holds a place: no "(R)" entry and no places count | screen |
| AC-2 | req-83/playReplacementsService.test.ts | AC-2: an empty result is ok with no names | unit |
| AC-3 | req-83/replacementsInPopup.test.tsx | AC-3: for each replacement only the display name and "(R)" are shown | screen |
| AC-3 | req-83/playReplacementsService.test.ts | AC-3: only the name of each row is returned; migration returns names only | unit |
| AC-4 | req-83/replacementsInPopup.test.tsx | AC-4: a person who is no longer returned ... is not listed | screen |
| AC-4 | req-83/playReplacementsService.test.ts | AC-4: it reads the applications ... adds no table policy | migration text |
| AC-5 | req-83/replacementsInPopup.test.tsx | AC-5: a play on a past date lists its replacements like a future play | screen |
| AC-6 | req-83/replacementsInPopup.test.tsx | AC-6: a member of the team sees the replacements of its play | screen |
| AC-6 | req-83/playReplacementsService.test.ts | AC-6: security definer + is_team_member; execute only for authenticated | migration text |
| AC-7 | req-83/replacementsInPopup.test.tsx | AC-7: (2 tests) message, players stay, Close works; no server details | screen |
| AC-7 | req-83/playReplacementsService.test.ts | AC-7: an error result or a thrown error is { ok: false } | unit |
| AC-8 | req-83/replacementsInPopup.test.tsx | AC-8: "(R)" is announced as "replacement" for every entry | screen |
## Older tests changed
None. Only the shared helper `app/__tests__/helpers/playsMock.ts` was extended: its fake `rpc` now also knows `play_replacements` (empty by default, so older pop-up tests see no replacements and no extra error text).
## Not automatable (manual checks)
- AC-6 (outsider sees nothing) and AC-4 on the real database: the tests only read the migration text and use a fake server. Check with three real accounts (owner, member, outsider) after the human applies the migration, as listed in the requirement.
- Pop-up readable and closable in portrait and landscape on iOS and Android; entries wrap and scale with system text size; VoiceOver/TalkBack reads "replacement" before the name.
## Mocks and fixtures
- `playsMock.ts`: `backend.state.replacements['<team>|<YYYY-MM-DD>'] = ['Name', ...]`, `backend.state.replacementsFails = 'reject' | 'error'`. The fake returns nothing for teams the user is not a member of.
- Fixed "today" 2026-06-15 (Monday); team `t1` plays on Mondays: past 2026-06-08, future 2026-06-22.

## Amendment: replacement players who are not in the team (design section 0)
These are Developer unit tests in `app/__tests__/unit/` (AC-9 to AC-12 are in issue #83 since 2026-12-12), not Test Designer acceptance tests.
| AC | Test file | What it checks | Type |
|---|---|---|---|
| AC-9 | unit/replacementPlayerPopup.test.tsx, unit/replacementPlayerService.test.ts | only the held play is in the calendar; the row is marked as a replacement | screen, unit |
| AC-10 | same two files | pop-up lists team players and "(R)" me; the play date is sent only for a replacement player | screen, unit |
| AC-11 | unit/replacementPlayerPopup.test.tsx | no "Call for replacement" button | screen |
| AC-6, AC-12 | unit/replacementPlayerService.test.ts | both functions answer only members or the holder for that team and date | migration text |

`playsMock.ts` gained `backend.state.holding = ['<team>|<YYYY-MM-DD>']`. No existing test was changed.

Manual check with a non-member account that holds a place: the play appears only on its date, the pop-up lists the team players and "(R)" name, no "Call for replacement"; after taking the place back, the play is gone.
