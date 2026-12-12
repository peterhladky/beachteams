/**
 * Test-only fakes for REQ-33 (create a team, My Teams list). No network, deterministic.
 *
 * - `backend.client` is what `getSupabase()` must return: `{ auth, rpc, from }`.
 *   It behaves like the database described in docs/design/REQ-33.md:
 *     * `rpc('create_team', args)` inserts a team whose owner is the logged-in user (never taken from args)
 *       and one `team_members` row for that user.
 *     * `from('teams').select(...).eq(col, value).order(col, { ascending })` is awaited like supabase-js.
 *       Row Level Security is emulated: only teams the logged-in user belongs to are ever returned.
 *       `eq` and `order` are applied only when the code asks for them.
 * - `pickerModule()` replaces `@react-native-community/datetimepicker`.
 */
import { createElement } from 'react';
import { Pressable, Text } from 'react-native';

import { createAuthMock, FAKE_SESSION } from './authMock';

export const ME = FAKE_SESSION.user.id;
export const SOMEONE_ELSE = 'user-2';

/** Directory of app users for the member search (REQ-40). Unconfirmed users are never returned by the fake server. */
export type DirectoryUser = { id: string; username: string; confirmed?: boolean };

export type TeamRecord = {
  id: string;
  owner_id: string;
  member_ids: string[];
  season: 'winter' | 'summer';
  year: number;
  place: string;
  court: string;
  weekday: number; // 1 = Monday
  start_time: string; // Postgres `time` comes back as HH:MM:SS
  end_time: string;
  /** Season dates "YYYY-MM-DD" (REQ-58). Default '2026-05-01' / '2026-09-30' when not seeded. */
  season_start?: string;
  season_end?: string;
  /** Court charge and charge per person (REQ-74). A number as the database returns `numeric`, or null when not set. */
  total_charge?: number | null;
  charge_per_person?: number | null;
  active: boolean;
  created_at: string;
  /** External players (REQ-41). Name and contact as the fake server stores them. */
  externals?: ExternalRecord[];
};

export type ExternalRecord = { id?: string; name: string; kind: 'email' | 'whatsapp'; value: string };

type Failure = false | 'reject' | 'error';
type Result = { data: unknown; error: { message: string; code?: string } | null };

export type CreateTeamArgs = Record<string, unknown>;

export function createTeamsBackend() {
  const auth = createAuthMock(FAKE_SESSION);
  const state = {
    teams: [] as TeamRecord[],
    listFails: false as Failure,
    saveFails: false as Failure,
    created: 0,
    directory: [] as DirectoryUser[],
    searchFails: false as Failure,
    /** Usernames by user id, used by `team_players` (REQ-39). Unknown ids get `user-<id>`. */
    usernames: {} as Record<string, string>,
    playersFails: false as Failure,
    /** Team ids whose `team_players` call fails (independent of `playersFails`). */
    playersFailFor: [] as string[],
    /** Confirmed registered members by lower-cased e-mail -> user id (REQ-41 AC-6, matched by the server on save). */
    registeredEmails: {} as Record<string, string>,
    /** `team_roster` fails (REQ-47): 'reject' = no network, 'error' = server error. */
    rosterFails: false as Failure,
    /** `update_team_details` only fails (REQ-74), in addition to `saveFails`. */
    detailsFails: false as Failure,
    /** `update_team_members` only fails (REQ-74), in addition to `saveFails`. */
    membersFails: false as Failure,
  };

  const rpc = jest.fn(async (name: string, args: CreateTeamArgs): Promise<Result> => {
    if (name === 'search_members') {
      if (state.searchFails === 'reject') throw new TypeError('Network request failed');
      if (state.searchFails === 'error') {
        return { data: null, error: { message: 'internal: search-secret-detail', code: 'XX000' } };
      }
      // Like the server function: min 2 characters, case-insensitive on the username, never me, not excluded, max 10.
      const q = String(args.p_query ?? '').trim().toLowerCase();
      const exclude = (args.p_exclude as string[] | undefined) ?? [];
      if (q.length < 2) return { data: [], error: null };
      const rows = state.directory
        .filter((u) => u.confirmed !== false && u.id !== ME && !exclude.includes(u.id))
        .filter((u) => u.username.toLowerCase().includes(q))
        .slice(0, 10)
        .map((u) => ({ id: u.id, username: u.username }));
      return { data: rows, error: null };
    }
    if (name === 'search_team_candidates') {
      // Like the server function (docs/design/REQ-46.md): owner only; min 2 characters, case-insensitive on the
      // username, never me, never a member of that team, not excluded, max 10; id + username only.
      if (state.searchFails === 'reject') throw new TypeError('Network request failed');
      if (state.searchFails === 'error') {
        return { data: null, error: { message: 'internal: search-secret-detail', code: 'XX000' } };
      }
      const t = state.teams.find((x) => x.id === String(args.p_team));
      if (!t || t.owner_id !== ME) return { data: null, error: { message: 'not found or not owner' } };
      const q = String(args.p_query ?? '').trim().toLowerCase();
      const exclude = (args.p_exclude as string[] | undefined) ?? [];
      if (q.length < 2) return { data: [], error: null };
      const rows = state.directory
        .filter((u) => u.confirmed !== false && u.id !== ME && !t.member_ids.includes(u.id) && !exclude.includes(u.id))
        .filter((u) => u.username.toLowerCase().includes(q))
        .slice(0, 10)
        .map((u) => ({ id: u.id, username: u.username }));
      return { data: rows, error: null };
    }
    if (name === 'add_team_members') {
      // Like the server function (docs/design/REQ-46.md): only the owner (from the session) can add; the role is
      // fixed to player; duplicates, the owner and existing members change nothing.
      if (state.saveFails === 'reject') throw new TypeError('Network request failed');
      if (state.saveFails === 'error') {
        return { data: null, error: { message: 'internal: add-secret-detail', code: 'XX000' } };
      }
      const t = state.teams.find((x) => x.id === String(args.p_team));
      if (!t || t.owner_id !== ME) return { data: null, error: { message: 'not found or not owner' } };
      for (const id of (args.p_member_ids as string[] | undefined) ?? []) {
        if (id !== ME && !t.member_ids.includes(id)) t.member_ids.push(id);
      }
      return { data: null, error: null };
    }
    if (name === 'team_roster') {
      // Like the server function (docs/design/REQ-47.md): owner only; every member with id, kind, name and owner flag,
      // owner first, then by name; no contact data.
      if (state.rosterFails === 'reject') throw new TypeError('Network request failed');
      if (state.rosterFails === 'error') {
        return { data: null, error: { message: 'internal: roster-secret-detail', code: 'XX000' } };
      }
      const t = state.teams.find((x) => x.id === String(args.p_team));
      if (!t || t.owner_id !== ME) return { data: null, error: { message: 'not found or not owner' } };
      const nameOf = (id: string) =>
        state.usernames[id] ?? state.directory.find((u) => u.id === id)?.username ?? `user-${id}`;
      const rows = [
        ...t.member_ids.map((id) => ({ id, kind: 'user', name: nameOf(id), is_owner: id === t.owner_id })),
        ...(t.externals ?? []).map((e, i) => ({
          id: e.id ?? `ext-${t.id}-${i}`,
          kind: 'external',
          name: e.name,
          is_owner: false,
        })),
      ].sort((a, b) => {
        if (a.is_owner !== b.is_owner) return a.is_owner ? -1 : 1;
        return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
      });
      return { data: rows, error: null };
    }
    if (name === 'update_team_members') {
      // Like the server function (docs/design/REQ-47.md): only the owner (from the session) can change membership in
      // one transaction; the owner can never be removed; ids of other teams are ignored.
      if (state.saveFails === 'reject' || state.membersFails === 'reject') throw new TypeError('Network request failed');
      if (state.saveFails === 'error' || state.membersFails === 'error') {
        return { data: null, error: { message: 'internal: update-secret-detail', code: 'XX000' } };
      }
      const t = state.teams.find((x) => x.id === String(args.p_team));
      if (!t || t.owner_id !== ME) return { data: null, error: { message: 'not found or not owner' } };
      const removeUsers = (args.p_remove_users as string[] | undefined) ?? [];
      const removeExternal = (args.p_remove_external as string[] | undefined) ?? [];
      const add = (args.p_add as string[] | undefined) ?? [];
      if (removeUsers.includes(t.owner_id)) return { data: null, error: { message: 'owner cannot be removed' } };
      t.member_ids = t.member_ids.filter((id) => !removeUsers.includes(id));
      t.externals = (t.externals ?? []).filter((e, i) => !removeExternal.includes(e.id ?? `ext-${t.id}-${i}`));
      for (const id of add) {
        if (id !== ME && !t.member_ids.includes(id)) t.member_ids.push(id);
      }
      return { data: null, error: null };
    }
    if (name === 'team_players') {
      // Like the server function (docs/design/REQ-39.md): only username and role, owner first then by username,
      // and an empty result when the caller does not belong to the team.
      const teamId = String(args.p_team);
      if (state.playersFails === 'reject' || state.playersFailFor.includes(teamId)) {
        throw new TypeError('Network request failed');
      }
      if (state.playersFails === 'error') {
        return { data: null, error: { message: 'internal: players-secret-detail', code: 'XX000' } };
      }
      const t = state.teams.find((x) => x.id === teamId);
      if (!t || !t.member_ids.includes(ME)) return { data: [], error: null };
      const nameOf = (id: string) => state.usernames[id] ?? `user-${id}`;
      const rows = t.member_ids
        .map((id) => ({ username: nameOf(id), role: id === t.owner_id ? 'owner' : 'player' }))
        .sort((a, b) => {
          if (a.role !== b.role) return a.role === 'owner' ? -1 : 1;
          return a.username.toLowerCase().localeCompare(b.username.toLowerCase());
        });
      return { data: rows, error: null };
    }
    if (name === 'set_team_active') {
      // Like the server function (docs/design/REQ-44.md): only the owner (taken from the session) can flip `active`.
      if (state.saveFails === 'reject') throw new TypeError('Network request failed');
      if (state.saveFails === 'error') {
        return { data: null, error: { message: 'internal: active-secret-detail', code: 'XX000' } };
      }
      const t = state.teams.find((x) => x.id === String(args.p_team));
      if (!t || t.owner_id !== ME) return { data: null, error: { message: 'not found or not owner' } };
      t.active = Boolean(args.p_active);
      return { data: null, error: null };
    }
    if (name === 'update_team_schedule') {
      // Like the server function (docs/design/REQ-58.md): only the owner (taken from the session) can change the
      // five schedule columns of that team; nothing else is touched. Same generic error for "not owner" and "missing".
      if (state.saveFails === 'reject') throw new TypeError('Network request failed');
      if (state.saveFails === 'error') {
        return { data: null, error: { message: 'internal: schedule-secret-detail', code: 'XX000' } };
      }
      const t = state.teams.find((x) => x.id === String(args.p_team));
      if (!t || t.owner_id !== ME) return { data: null, error: { message: 'not found or not owner' } };
      t.weekday = Number(args.p_weekday);
      t.start_time = String(args.p_start_time);
      t.end_time = String(args.p_end_time);
      t.season_start = String(args.p_season_start);
      t.season_end = String(args.p_season_end);
      return { data: null, error: null };
    }
    if (name === 'update_team_details') {
      // Like the server function (docs/design/REQ-74.md): only the owner (taken from the session) can change exactly
      // seven columns of that team; season, year, place, court, active and owner stay. Same generic error for
      // "not owner" and "missing". Charges may be null (cleared).
      if (state.saveFails === 'reject' || state.detailsFails === 'reject') throw new TypeError('Network request failed');
      if (state.saveFails === 'error' || state.detailsFails === 'error') {
        return { data: null, error: { message: 'internal: details-secret-detail', code: 'XX000' } };
      }
      const t = state.teams.find((x) => x.id === String(args.p_team));
      if (!t || t.owner_id !== ME) return { data: null, error: { message: 'not found or not owner' } };
      t.weekday = Number(args.p_weekday);
      t.start_time = String(args.p_start_time);
      t.end_time = String(args.p_end_time);
      t.season_start = String(args.p_season_start);
      t.season_end = String(args.p_season_end);
      t.total_charge = args.p_total_charge === null || args.p_total_charge === undefined ? null : Number(args.p_total_charge);
      t.charge_per_person =
        args.p_charge_per_person === null || args.p_charge_per_person === undefined ? null : Number(args.p_charge_per_person);
      return { data: null, error: null };
    }
    if (name !== 'create_team') return { data: null, error: { message: `unknown function ${name}` } };
    if (state.saveFails === 'reject') throw new TypeError('Network request failed');
    if (state.saveFails === 'error') {
      return { data: null, error: { message: 'internal: boom-secret-detail', code: 'XX000' } };
    }
    state.created += 1;
    const id = `new-team-${state.created}`;
    // REQ-41: like the 13-argument create_team. WhatsApp contacts are always stored; an e-mail that belongs to a
    // confirmed member makes that member a player and stores nothing; the owner's own e-mail is skipped.
    const matchedIds: string[] = [];
    const externals: ExternalRecord[] = [];
    const sent = Array.isArray(args.p_external)
      ? (args.p_external as { name: string; kind: 'email' | 'whatsapp'; contact: string }[])
      : [];
    for (const item of sent) {
      const name = String(item.name).trim();
      if (item.kind === 'email') {
        const email = String(item.contact).trim().toLowerCase();
        const userId = state.registeredEmails[email];
        if (userId) {
          if (userId !== ME) matchedIds.push(userId);
          continue;
        }
        externals.push({ name, kind: 'email', value: email });
      } else {
        externals.push({ name, kind: 'whatsapp', value: String(item.contact).replace(/\s/g, '') });
      }
    }
    state.teams.push({
      id,
      owner_id: ME, // taken from the session, like auth.uid() on the server
      // Owner first, then the chosen members (the server removes the owner and duplicates).
      member_ids: [
        ME,
        ...new Set([...((args.p_member_ids as string[] | undefined) ?? []), ...matchedIds].filter((id) => id !== ME)),
      ],
      externals,
      season: args.p_season as 'winter' | 'summer',
      year: Number(args.p_year),
      place: String(args.p_place),
      court: String(args.p_court),
      weekday: Number(args.p_weekday),
      start_time: String(args.p_start_time),
      end_time: String(args.p_end_time),
      season_start: String(args.p_season_start),
      season_end: String(args.p_season_end),
      active: true,
      created_at: new Date(Date.UTC(2026, 11, 1, 0, state.created)).toISOString(),
    });
    return { data: id, error: null };
  });

  const from = jest.fn((table: string) => {
    const filters: [string, unknown][] = [];
    let order: { column: string; ascending: boolean } | null = null;
    let one: false | 'single' | 'maybe' = false;
    const builder = {
      select: () => builder,
      single: () => {
        one = 'single';
        return builder;
      },
      maybeSingle: () => {
        one = 'maybe';
        return builder;
      },
      eq: (column: string, value: unknown) => {
        filters.push([column, value]);
        return builder;
      },
      order: (column: string, options?: { ascending?: boolean }) => {
        order = { column, ascending: options?.ascending ?? true };
        return builder;
      },
      limit: () => builder,
      then: (resolve: (r: Result) => unknown, reject?: (e: unknown) => unknown) => {
        const run = async (): Promise<Result> => {
          if (table === 'team_external_players') {
            if (state.listFails === 'reject') throw new TypeError('Network request failed');
            // RLS: names for members of the team; the nested contact only for the owner
            // (a one-to-one embed comes back as an object, or null when no contact row is visible).
            const wanted = filters.find(([column]) => column === 'team_id')?.[1];
            const rows = state.teams
              .filter((t) => t.member_ids.includes(ME) && (wanted === undefined || t.id === wanted))
              .flatMap((t) =>
                (t.externals ?? []).map((e) => ({
                  name: e.name,
                  team_external_contacts: t.owner_id === ME ? { kind: e.kind, value: e.value } : null,
                })),
              );
            return { data: rows, error: null };
          }
          if (table !== 'teams') return { data: null, error: { message: `unknown table ${table}` } };
          if (state.listFails === 'reject') throw new TypeError('Network request failed');
          if (state.listFails === 'error') return { data: null, error: { message: 'internal: list-secret-detail' } };
          let rows = state.teams.filter((t) => t.member_ids.includes(ME)); // RLS
          for (const [column, value] of filters) {
            rows = rows.filter((t) => (t as unknown as Record<string, unknown>)[column] === value);
          }
          if (order) {
            const { column, ascending } = order;
            rows = [...rows].sort((a, b) => {
              const av = String((a as unknown as Record<string, unknown>)[column]);
              const bv = String((b as unknown as Record<string, unknown>)[column]);
              return ascending ? av.localeCompare(bv) : bv.localeCompare(av);
            });
          }
          return {
            data: rows.map((t) => ({
              id: t.id,
              owner_id: t.owner_id,
              active: t.active,
              created_at: t.created_at,
              season: t.season,
              year: t.year,
              place: t.place,
              court: t.court,
              weekday: t.weekday,
              start_time: t.start_time,
              end_time: t.end_time,
              season_start: t.season_start ?? '2026-05-01',
              season_end: t.season_end ?? '2026-09-30',
              total_charge: t.total_charge ?? null,
              charge_per_person: t.charge_per_person ?? null,
              team_members: [{ count: t.member_ids.length }],
              team_external_players: [{ count: (t.externals ?? []).length }],
            })),
            error: null,
          };
        };
        const shaped = run().then((r): Result => {
          if (!one || r.error) return r;
          const rows = r.data as unknown[];
          if (rows.length === 1) return { data: rows[0], error: null };
          if (rows.length === 0 && one === 'maybe') return { data: null, error: null };
          return { data: null, error: { message: 'no single row', code: 'PGRST116' } };
        });
        return shaped.then(resolve, reject);
      },
    };
    return builder;
  });

  return {
    auth,
    state,
    rpc,
    from,
    client: { auth, rpc, from },
    reset() {
      state.teams = [];
      state.listFails = false;
      state.saveFails = false;
      state.created = 0;
      state.directory = [];
      state.searchFails = false;
      state.usernames = {};
      state.playersFails = false;
      state.playersFailFor = [];
      state.registeredEmails = {};
      state.rosterFails = false;
      state.detailsFails = false;
      state.membersFails = false;
      auth.__setSession(FAKE_SESSION);
      rpc.mockClear();
      from.mockClear();
    },
    seed(...teams: TeamRecord[]) {
      state.teams.push(...teams);
    },
  };
}

export const backend = createTeamsBackend();

export function team(overrides: Partial<TeamRecord> & Pick<TeamRecord, 'id' | 'place' | 'court'>): TeamRecord {
  return {
    owner_id: ME,
    member_ids: [ME],
    season: 'summer',
    year: 2026,
    weekday: 1,
    start_time: '18:00:00',
    end_time: '19:30:00',
    active: true,
    created_at: '2026-03-01T10:00:00.000Z',
    ...overrides,
  };
}

/** Value the fake picker reports when its "Confirm picker" button is pressed. */
export const pickerControl: { next: Date } = { next: new Date(2026, 0, 15, 12, 0) };

type PickerProps = {
  mode?: string;
  onChange?: (event: { type: string; nativeEvent: { timestamp: number } }, date?: Date) => void;
};

function FakePicker({ onChange }: PickerProps) {
  return createElement(
    Pressable,
    {
      accessibilityRole: 'button',
      accessibilityLabel: 'Confirm picker',
      onPress: () =>
        onChange?.({ type: 'set', nativeEvent: { timestamp: pickerControl.next.getTime() } }, pickerControl.next),
    },
    createElement(Text, null, 'Confirm picker'),
  );
}

export function pickerModule() {
  return {
    __esModule: true,
    default: FakePicker,
    DateTimePickerAndroid: {
      // Used instead of the component when the app opens the native Android dialog.
      open: ({ onChange }: PickerProps) =>
        onChange?.({ type: 'set', nativeEvent: { timestamp: pickerControl.next.getTime() } }, pickerControl.next),
      dismiss: () => Promise.resolve(true),
    },
  };
}
