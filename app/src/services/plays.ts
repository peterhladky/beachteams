export type Play = {
  date: string; // YYYY-MM-DD
  teamId: string;
  place: string;
  court: string;
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  /** Set when I am not in the team and hold a replacement place for this one play. */
  asReplacement?: boolean;
};

export type PlayerName = { name: string; isOwner: boolean; isExternal: boolean };

export type ListPlaysResult = { ok: true; plays: Play[] } | { ok: false };
export type ListPlayNamesResult = { ok: true; players: PlayerName[] } | { ok: false };

type PlayRow = {
  play_date: string;
  team_id: string;
  place: string;
  court: string;
  start_time: string;
  end_time: string;
  as_replacement?: boolean;
};

type NameRow = { name: string; is_owner: boolean; is_external: boolean };

/** Development only: logs the error code and message. */
function logDevError(err: unknown): void {
  if (!__DEV__) return;
  const { code, message } = (err ?? {}) as { code?: unknown; message?: unknown };
  console.warn('[plays] failed', { code: code ?? null, message: message ?? String(err) });
}

function client() {
  // Loaded on first use, like services/teams.ts, so the Supabase client cannot stop the app from opening.
  const { getSupabase } = require('../lib/supabase') as typeof import('../lib/supabase');
  return getSupabase();
}

/** `HH:MM:SS` from the database -> `HH:MM`. */
const trimTime = (time: string) => time.slice(0, 5);

/** Plays of the logged-in member's active teams in one month (`month` is 1-12), calculated in the database. */
export async function listPlays(year: number, month: number): Promise<ListPlaysResult> {
  try {
    const { data, error } = await client().rpc('my_plays', { p_year: year, p_month: month });
    if (error) {
      logDevError(error);
      return { ok: false };
    }
    const rows = (data ?? []) as PlayRow[];
    return {
      ok: true,
      plays: rows.map((row) => ({
        date: row.play_date,
        teamId: row.team_id,
        place: row.place,
        court: row.court,
        startTime: trimTime(row.start_time),
        endTime: trimTime(row.end_time),
        ...(row.as_replacement ? { asReplacement: true } : {}),
      })),
    };
  } catch (err) {
    logDevError(err);
    return { ok: false };
  }
}

export type ListPlayReplacementsResult = { ok: true; names: string[] } | { ok: false };

/** Display names of the members who hold a place in a replacement offer for one play (names only). */
export async function listPlayReplacements(teamId: string, date: string): Promise<ListPlayReplacementsResult> {
  try {
    const { data, error } = await client().rpc('play_replacements', { p_team: teamId, p_play_date: date });
    if (error) {
      logDevError(error);
      return { ok: false };
    }
    const rows = (data ?? []) as { name: string }[];
    return { ok: true, names: rows.map((row) => row.name) };
  } catch (err) {
    logDevError(err);
    return { ok: false };
  }
}

/**
 * Names of the players of one team (names only, no contact details).
 * Someone who is not in the team passes the date of the play they hold a replacement place in.
 */
export async function listPlayNames(teamId: string, replacementDate?: string): Promise<ListPlayNamesResult> {
  try {
    const args = replacementDate ? { p_team: teamId, p_play_date: replacementDate } : { p_team: teamId };
    const { data, error } = await client().rpc('play_player_names', args);
    if (error) {
      logDevError(error);
      return { ok: false };
    }
    const rows = (data ?? []) as NameRow[];
    return {
      ok: true,
      players: rows.map((row) => ({ name: row.name, isOwner: row.is_owner, isExternal: row.is_external })),
    };
  } catch (err) {
    logDevError(err);
    return { ok: false };
  }
}
