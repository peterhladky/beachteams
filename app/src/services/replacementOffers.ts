export type OfferPlayer = {
  userId: string | null;
  externalId: string | null;
  name: string;
  isOwner: boolean;
  isMe: boolean;
  inOffer: boolean;
};

export type Candidate = { id: string; username: string };

export type ListOfferPlayersResult = { ok: true; players: OfferPlayer[] } | { ok: false };
export type ListCandidatesResult = { ok: true; candidates: Candidate[] } | { ok: false };
export type SaveOfferResult = { ok: true } | { ok: false; reason: 'duplicate' | 'failed' };

export type SaveOfferInput = {
  teamId: string;
  date: string; // YYYY-MM-DD
  userIds: string[];
  externalIds: string[];
  charge: number | null;
  recipientIds: string[];
};

type PlayerRow = {
  user_id: string | null;
  external_id: string | null;
  name: string;
  is_owner: boolean;
  is_me: boolean;
  in_offer: boolean;
};

type CandidateRow = { id: string; username: string };

/** Development only: logs the error code and message. */
function logDevError(err: unknown): void {
  if (!__DEV__) return;
  const { code, message } = (err ?? {}) as { code?: unknown; message?: unknown };
  console.warn('[replacementOffers] failed', { code: code ?? null, message: message ?? String(err) });
}

function client() {
  // Loaded on first use, like services/plays.ts, so the Supabase client cannot stop the app from opening.
  const { getSupabase } = require('../lib/supabase') as typeof import('../lib/supabase');
  return getSupabase();
}

/** All players of one team for one play date (names only), with a flag for "already in an offer". */
export async function listOfferPlayers(teamId: string, date: string): Promise<ListOfferPlayersResult> {
  try {
    const { data, error } = await client().rpc('replacement_offer_players', { p_team: teamId, p_play_date: date });
    if (error) {
      logDevError(error);
      return { ok: false };
    }
    const rows = (data ?? []) as PlayerRow[];
    return {
      ok: true,
      players: rows.map((row) => ({
        userId: row.user_id,
        externalId: row.external_id,
        name: row.name,
        isOwner: row.is_owner,
        isMe: row.is_me,
        inOffer: row.in_offer,
      })),
    };
  } catch (err) {
    logDevError(err);
    return { ok: false };
  }
}

/** Registered users that can be contacted (not players of the team). Only id and username are used. */
export async function listReplacementCandidates(teamId: string): Promise<ListCandidatesResult> {
  try {
    const { data, error } = await client().rpc('replacement_candidates', { p_team: teamId });
    if (error) {
      logDevError(error);
      return { ok: false };
    }
    const rows = (data ?? []) as CandidateRow[];
    return { ok: true, candidates: rows.map((row) => ({ id: row.id, username: row.username })) };
  } catch (err) {
    logDevError(err);
    return { ok: false };
  }
}

export type MyOfferPlayer = { name: string; isOwner: boolean; isExternal: boolean; needsReplacement: boolean };

export type MyOffer = {
  id: string;
  playDate: string; // YYYY-MM-DD
  charge: number | null;
  season: string;
  year: number;
  place: string;
  court: string;
  startTime: string;
  endTime: string;
  players: MyOfferPlayer[];
  placesTotal: number;
  placesTaken: number;
  iHoldPlace: boolean;
  cancelled: boolean;
  cancelNote: string | null;
};

export type ListMyOffersResult = { ok: true; offers: MyOffer[] } | { ok: false };

type MyOfferRow = {
  offer_id: string;
  play_date: string;
  charge: number | string | null;
  season: string;
  year: number;
  place: string;
  court: string;
  start_time: string;
  end_time: string;
  players: { name: string; is_owner: boolean; is_external: boolean; needs_replacement: boolean }[] | null;
  places_total: number;
  places_taken: number;
  i_hold_place: boolean;
  cancelled?: boolean | null;
  cancel_note?: string | null;
};

/** Offers meant for the logged-in member (the server decides which). Names only, never contact data. */
export async function listMyReplacementOffers(): Promise<ListMyOffersResult> {
  try {
    const { data, error } = await client().rpc('my_replacement_offers');
    if (error) {
      logDevError(error);
      return { ok: false };
    }
    const rows = (data ?? []) as MyOfferRow[];
    return {
      ok: true,
      offers: rows.map((row) => ({
        id: row.offer_id,
        playDate: row.play_date,
        charge: row.charge === null || row.charge === undefined ? null : Number(row.charge),
        season: row.season,
        year: row.year,
        place: row.place,
        court: row.court,
        startTime: row.start_time,
        endTime: row.end_time,
        players: (row.players ?? []).map((p) => ({
          name: p.name,
          isOwner: p.is_owner,
          isExternal: p.is_external,
          needsReplacement: p.needs_replacement,
        })),
        placesTotal: Number(row.places_total ?? 0),
        placesTaken: Number(row.places_taken ?? 0),
        iHoldPlace: row.i_hold_place === true,
        cancelled: row.cancelled === true,
        cancelNote: row.cancel_note ?? null,
      })),
    };
  } catch (err) {
    logDevError(err);
    return { ok: false };
  }
}

export type ApplyResult = { ok: true } | { ok: false; reason: 'full' | 'failed' };
export type WithdrawResult = { ok: true } | { ok: false };

/** Applies for one place. The server decides if one is free. No server message is returned. */
export async function applyForOffer(offerId: string): Promise<ApplyResult> {
  try {
    const { data, error } = await client().rpc('apply_for_replacement_offer', { p_offer: offerId });
    if (error) {
      logDevError(error);
      return { ok: false, reason: 'failed' };
    }
    if (data === 'applied') return { ok: true };
    if (data === 'full') return { ok: false, reason: 'full' };
    return { ok: false, reason: 'failed' };
  } catch (err) {
    logDevError(err);
    return { ok: false, reason: 'failed' };
  }
}

/** Takes back the caller's own application. */
export async function withdrawApplication(offerId: string): Promise<WithdrawResult> {
  try {
    const { error } = await client().rpc('withdraw_replacement_application', { p_offer: offerId });
    if (error) {
      logDevError(error);
      return { ok: false };
    }
    return { ok: true };
  } catch (err) {
    logDevError(err);
    return { ok: false };
  }
}

export type CancellableOffer = { id: string; playerNames: string };
export type ListCancellableResult = { ok: true; offers: CancellableOffer[] } | { ok: false };
export type CancelOfferResult = { ok: true } | { ok: false };

/** Offers of one play that the logged-in member may cancel (the server decides). */
export async function listCancellableOffers(teamId: string, date: string): Promise<ListCancellableResult> {
  try {
    const { data, error } = await client().rpc('play_cancellable_offers', { p_team: teamId, p_play_date: date });
    if (error) {
      logDevError(error);
      return { ok: false };
    }
    const rows = (data ?? []) as { offer_id: string; player_names: string | null }[];
    return { ok: true, offers: rows.map((row) => ({ id: row.offer_id, playerNames: row.player_names ?? '' })) };
  } catch (err) {
    logDevError(err);
    return { ok: false };
  }
}

/** Cancels one offer with an optional note. No server message is returned. */
export async function cancelOffer(offerId: string, note: string | null): Promise<CancelOfferResult> {
  try {
    const { error } = await client().rpc('cancel_replacement_offer', { p_offer: offerId, p_note: note });
    if (error) {
      logDevError(error);
      return { ok: false };
    }
    return { ok: true };
  } catch (err) {
    logDevError(err);
    return { ok: false };
  }
}

/** Asks the server to push the new offer to the players it is meant for. Not awaited; every failure is ignored. */
function notifyOffer(offerId: string): void {
  try {
    Promise.resolve(client().functions.invoke('notify-offer', { body: { offerId } })).catch(logDevError);
  } catch (err) {
    logDevError(err);
  }
}

/** Saves one offer. No server message is ever returned to the caller. */
export async function saveOffer(input: SaveOfferInput): Promise<SaveOfferResult> {
  try {
    const { data, error } = await client().rpc('create_replacement_offer', {
      p_team: input.teamId,
      p_play_date: input.date,
      p_user_ids: input.userIds,
      p_external_ids: input.externalIds,
      p_charge: input.charge,
      p_recipient_ids: input.recipientIds,
    });
    if (error) {
      logDevError(error);
      const { code, message } = error as { code?: unknown; message?: unknown };
      const duplicate = code === '23505' || (typeof message === 'string' && /already in an offer/i.test(message));
      return { ok: false, reason: duplicate ? 'duplicate' : 'failed' };
    }
    if (typeof data === 'string') notifyOffer(data);
    return { ok: true };
  } catch (err) {
    logDevError(err);
    return { ok: false, reason: 'failed' };
  }
}
