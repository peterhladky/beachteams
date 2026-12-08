/**
 * Test-only fake backend for REQ-80 (replacement offers). No network, deterministic.
 *
 * Builds on the REQ-73 fake (`my_plays`, `play_player_names`) and adds the three database functions of
 * docs/design/REQ-80.md:
 *   - `replacement_offer_players({ p_team, p_play_date })` -> rows of ALL players of the team
 *     `{ user_id | null, external_id | null, name, is_owner, is_me, in_offer }`
 *   - `replacement_candidates({ p_team })` -> `{ id, username }` of registered users that are NOT players of the team
 *     (the fake applies this rule itself)
 *   - `create_replacement_offer({ p_team, p_play_date, p_user_ids, p_external_ids, p_charge, p_recipient_ids })`
 * `from` fails: the feature must read and write through these functions only.
 */
import { createPlaysBackend } from './playsMock';

export type OfferPlayerRow = {
  user_id: string | null;
  external_id: string | null;
  name: string;
  is_owner: boolean;
  is_me: boolean;
  in_offer: boolean;
};

export type RegisteredUser = { id: string; username: string; email?: string };

type Failure = false | 'reject' | 'error' | 'duplicate';

export type SavedOffer = {
  team: string;
  date: string;
  userIds: string[];
  externalIds: string[];
  /** `null` = no charge (a stored 0 is treated the same). */
  charge: number | null;
  recipientIds: string[];
};

export function createOffersBackend() {
  const plays = createPlaysBackend();
  const state = {
    /** Players of each team as the database function would return them for the play date. */
    players: {} as Record<string, OfferPlayerRow[]>,
    /** Every registered user of the app. */
    users: [] as RegisteredUser[],
    /** `replacement_offer_players` and `replacement_candidates` fail. */
    loadFails: false as Failure,
    /** `create_replacement_offer` fails. `'duplicate'` = unique violation 23505. */
    saveFails: false as Failure,
  };

  const failure = (kind: Exclude<Failure, false>) => {
    if (kind === 'reject') throw new TypeError('Network request failed');
    if (kind === 'duplicate') {
      return {
        data: null,
        error: { message: 'duplicate key value violates unique constraint secret-detail', code: '23505' },
      };
    }
    return { data: null, error: { message: 'internal: offer-secret-detail', code: 'XX000' } };
  };

  const rpc = jest.fn(async (name: string, args: Record<string, unknown>) => {
    if (name === 'replacement_offer_players') {
      if (state.loadFails) return failure(state.loadFails);
      return { data: state.players[String(args.p_team)] ?? [], error: null };
    }
    if (name === 'replacement_candidates') {
      if (state.loadFails) return failure(state.loadFails);
      const team = state.players[String(args.p_team)] ?? [];
      const inTeam = new Set(team.map((p) => p.user_id).filter(Boolean));
      return { data: state.users.filter((u) => !inTeam.has(u.id)), error: null };
    }
    if (name === 'create_replacement_offer') {
      if (state.saveFails) return failure(state.saveFails);
      return { data: 'offer-1', error: null };
    }
    return plays.rpc(name, args);
  });

  /** Arguments of every `create_replacement_offer` call, normalised and with sorted id lists. */
  const saves = (): SavedOffer[] =>
    rpc.mock.calls
      .filter(([name]) => name === 'create_replacement_offer')
      .map(([, a]) => ({
        team: String(a.p_team),
        date: String(a.p_play_date),
        userIds: [...((a.p_user_ids as string[] | null) ?? [])].sort(),
        externalIds: [...((a.p_external_ids as string[] | null) ?? [])].sort(),
        charge: a.p_charge === undefined || a.p_charge === null || Number(a.p_charge) === 0 ? null : Number(a.p_charge),
        recipientIds: [...((a.p_recipient_ids as string[] | null) ?? [])].sort(),
      }));

  return {
    state,
    plays,
    client: { auth: plays.client.auth, rpc, from: plays.from },
    rpc,
    from: plays.from,
    saves,
    reset() {
      plays.reset();
      state.players = {};
      state.users = [];
      state.loadFails = false;
      state.saveFails = false;
      rpc.mockClear();
    },
  };
}

export const offers = createOffersBackend();
