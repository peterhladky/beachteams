/**
 * Test-only fake backend for REQ-73 (Play calendar). No network, deterministic.
 *
 * `backend.client` is what `getSupabase()` must return: `{ auth, rpc, from }`.
 * `rpc` behaves like the two database functions of docs/design/REQ-73.md:
 *   - `my_plays({ p_year, p_month })`: one row per weekly occurrence of every ACTIVE team of the logged-in user,
 *     between season_start and season_end (inclusive), on the team's ISO weekday (1 = Monday), inside that month.
 *   - `play_player_names({ p_team, p_play_date? })`: names only; empty for teams the user does not belong to,
 *     unless the user holds a replacement place for that team and date (REQ-83, `state.holding`).
 * `from` is a spy that fails: the feature must read through the two functions only.
 */
import { createAuthMock, FAKE_SESSION } from './authMock';

export const ME = FAKE_SESSION.user.id;
export const SOMEONE_ELSE = 'user-2';

export type PlayTeam = {
  id: string;
  member_ids: string[];
  active: boolean;
  place: string;
  court: string;
  weekday: number; // 1 = Monday
  start_time: string; // HH:MM:SS as Postgres `time`
  end_time: string;
  season_start: string; // YYYY-MM-DD
  season_end: string;
};

export type PlayerName = { name: string; is_owner: boolean; is_external: boolean };

type Failure = false | 'reject' | 'error';

export const playTeam = (over: Partial<PlayTeam> & { id: string }): PlayTeam => ({
  member_ids: [ME],
  active: true,
  place: 'Alpha',
  court: '3',
  weekday: 1,
  start_time: '18:00:00',
  end_time: '19:30:00',
  season_start: '2026-05-01',
  season_end: '2026-09-30',
  ...over,
});

function isoWeekday(dateText: string): number {
  const d = new Date(`${dateText}T00:00:00Z`);
  return d.getUTCDay() === 0 ? 7 : d.getUTCDay();
}

const pad = (n: number) => String(n).padStart(2, '0');

export function createPlaysBackend() {
  const auth = createAuthMock(FAKE_SESSION);
  const state = {
    teams: [] as PlayTeam[],
    names: {} as Record<string, PlayerName[]>,
    /** `my_plays` fails: 'reject' = no network, 'error' = server error. Applies to every call while set. */
    playsFails: false as Failure,
    /** `play_player_names` fails. */
    namesFails: false as Failure,
    /** `play_replacements` rows by `<team id>|<YYYY-MM-DD>`: display names of everyone holding a place (REQ-83). */
    replacements: {} as Record<string, string[]>,
    /** `play_replacements` fails (REQ-83). */
    replacementsFails: false as Failure,
    /** `<team id>|<YYYY-MM-DD>` of plays where the logged-in user holds a replacement place (REQ-83). */
    holding: [] as string[],
    /** When set, `my_plays` waits for this promise before answering (loading state). */
    playsGate: null as Promise<void> | null,
  };

  const rpc = jest.fn(async (name: string, args: Record<string, unknown>) => {
    if (name === 'my_plays') {
      if (state.playsGate) await state.playsGate;
      if (state.playsFails === 'reject') throw new TypeError('Network request failed');
      if (state.playsFails === 'error') {
        return { data: null, error: { message: 'internal: plays-secret-detail', code: 'XX000' } };
      }
      const year = Number(args.p_year);
      const month = Number(args.p_month);
      const prefix = `${year}-${pad(month)}-`;
      const rows: Record<string, unknown>[] = [];
      for (let day = 1; day <= 31; day++) {
        const date = `${prefix}${pad(day)}`;
        if (new Date(`${date}T00:00:00Z`).getUTCMonth() + 1 !== month) break;
        for (const t of state.teams) {
          if (!t.active || !t.member_ids.includes(ME)) continue;
          if (date < t.season_start || date > t.season_end) continue;
          if (isoWeekday(date) !== t.weekday) continue;
          rows.push({
            play_date: date,
            team_id: t.id,
            place: t.place,
            court: t.court,
            start_time: t.start_time,
            end_time: t.end_time,
          });
        }
      }
      for (const key of state.holding) {
        const [teamId, date] = key.split('|');
        const t = state.teams.find((x) => x.id === teamId);
        if (!t || !t.active || t.member_ids.includes(ME) || !date.startsWith(prefix)) continue;
        rows.push({
          play_date: date,
          team_id: t.id,
          place: t.place,
          court: t.court,
          start_time: t.start_time,
          end_time: t.end_time,
          as_replacement: true,
        });
      }
      return { data: rows, error: null };
    }
    if (name === 'play_player_names') {
      if (state.namesFails === 'reject') throw new TypeError('Network request failed');
      if (state.namesFails === 'error') {
        return { data: null, error: { message: 'internal: names-secret-detail', code: 'XX000' } };
      }
      const team = state.teams.find((t) => t.id === args.p_team);
      const holds = state.holding.includes(`${String(args.p_team)}|${String(args.p_play_date)}`);
      if (!team || !(team.member_ids.includes(ME) || holds)) return { data: [], error: null };
      return { data: state.names[team.id] ?? [], error: null };
    }
    if (name === 'play_replacements') {
      if (state.replacementsFails === 'reject') throw new TypeError('Network request failed');
      if (state.replacementsFails === 'error') {
        return { data: null, error: { message: 'internal: replacements-secret-detail', code: 'XX000' } };
      }
      const team = state.teams.find((t) => t.id === args.p_team);
      const holds = state.holding.includes(`${String(args.p_team)}|${String(args.p_play_date)}`);
      if (!team || !(team.member_ids.includes(ME) || holds)) return { data: [], error: null };
      const names = state.replacements[`${String(args.p_team)}|${String(args.p_play_date)}`] ?? [];
      return { data: names.map((n) => ({ name: n })), error: null };
    }
    return { data: null, error: { message: `unknown function ${name}`, code: '42883' } };
  });

  const from = jest.fn((table: string) => {
    throw new Error(`REQ-73 must read through rpc only, but the code queried table "${table}"`);
  });

  return {
    state,
    client: { auth, rpc, from },
    rpc,
    from,
    seed(...teams: PlayTeam[]) {
      state.teams.push(...teams);
    },
    reset() {
      state.teams = [];
      state.names = {};
      state.playsFails = false;
      state.namesFails = false;
      state.replacements = {};
      state.replacementsFails = false;
      state.holding = [];
      state.playsGate = null;
      rpc.mockClear();
      from.mockClear();
    },
    /** `my_plays` calls so far as `[year, month]`. */
    playsCalls(): [number, number][] {
      return rpc.mock.calls
        .filter(([name]) => name === 'my_plays')
        .map(([, args]) => [Number(args.p_year), Number(args.p_month)]);
    },
  };
}

export const backend = createPlaysBackend();
