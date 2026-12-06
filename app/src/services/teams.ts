import { sortTeams } from '../lib/teamSort';
import { parseCharge, type TeamFormValues } from '../lib/teamValidation';

export type TeamSummary = {
  id: string;
  season: string;
  year: number;
  place: string;
  court: string;
  weekday: number;
  startTime: string;
  endTime: string;
  players: number;
  isOwner: boolean;
  createdAt: string;
};

export type ListTeamsResult = { ok: true; teams: TeamSummary[] } | { ok: false };
export type CreateTeamResult = { ok: true } | { ok: false; kind: 'network' | 'unknown' };

type TeamRow = {
  id: string;
  season: string;
  year: number;
  place: string;
  court: string;
  weekday: number;
  start_time: string;
  end_time: string;
  created_at: string;
  owner_id: string;
  team_members: { count: number }[] | null;
};

/** Development only: logs the error code and message, never form values. */
function logDevError(err: unknown): void {
  if (!__DEV__) return;
  const { code, message } = (err ?? {}) as { code?: unknown; message?: unknown };
  console.warn('[teams] failed', { code: code ?? null, message: message ?? String(err) });
}

function client() {
  // Loaded on first use, like services/registration.ts, so the Supabase client cannot stop the app from opening.
  const { getSupabase } = require('../lib/supabase') as typeof import('../lib/supabase');
  return getSupabase();
}

/**
 * Active teams the logged-in member belongs to, in My Teams order (see sortTeams).
 * Row Level Security decides which rows are visible. The owner id is only used to set `isOwner`.
 */
export async function listMyTeams(): Promise<ListTeamsResult> {
  try {
    const supabase = client();
    const { data, error } = await supabase
      .from('teams')
      .select('id, season, year, place, court, weekday, start_time, end_time, created_at, owner_id, team_members(count)')
      .eq('active', true);
    if (error) {
      logDevError(error);
      return { ok: false };
    }
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user.id;
    const rows = (data ?? []) as unknown as TeamRow[];
    return {
      ok: true,
      teams: sortTeams(
        rows.map((row) => ({
          id: row.id,
          season: row.season,
          year: row.year,
          place: row.place,
          court: row.court,
          weekday: row.weekday,
          startTime: row.start_time,
          endTime: row.end_time,
          players: row.team_members?.[0]?.count ?? 1,
          isOwner: userId !== undefined && row.owner_id === userId,
          createdAt: row.created_at,
        })),
      ),
    };
  } catch (e) {
    logDevError(e);
    return { ok: false };
  }
}

export type TeamPlayer = { username: string; isOwner: boolean };
export type ListPlayersResult = { ok: true; players: TeamPlayer[] } | { ok: false };

/** Usernames of one team's players, owner first. The server returns username and role only, and only to team members. */
export async function listTeamPlayers(teamId: string): Promise<ListPlayersResult> {
  try {
    const { data, error } = await client().rpc('team_players', { p_team: teamId });
    if (error) {
      logDevError(error);
      return { ok: false };
    }
    const rows = (data ?? []) as { username: string; role: string }[];
    return { ok: true, players: rows.map((row) => ({ username: row.username, isOwner: row.role === 'owner' })) };
  } catch (e) {
    logDevError(e);
    return { ok: false };
  }
}

export type Member = { id: string; username: string };
export type SearchMembersResult = { ok: true; members: Member[] } | { ok: false };

/** Finds app users by username. The server returns id and username only; it hides the caller and unconfirmed accounts. */
export async function searchMembers(query: string, excludeIds: string[]): Promise<SearchMembersResult> {
  try {
    const { data, error } = await client().rpc('search_members', { p_query: query, p_exclude: excludeIds });
    if (error) {
      logDevError(error);
      return { ok: false };
    }
    const rows = (data ?? []) as { id: string; username: string }[];
    return { ok: true, members: rows.map((row) => ({ id: row.id, username: row.username })) };
  } catch (e) {
    logDevError(e);
    return { ok: false };
  }
}

/**
 * Saves a team with its members. The owner and the member role are set by the database function;
 * the app sends only the ids of the chosen members.
 */
export async function createTeam(values: TeamFormValues, memberIds: string[]): Promise<CreateTeamResult> {
  try {
    const { error } = await client().rpc('create_team', {
      p_season: values.season,
      p_year: Number(values.year.trim()),
      p_place: values.place.trim(),
      p_court: values.court.trim(),
      p_weekday: values.weekday,
      p_start_time: values.startTime,
      p_end_time: values.endTime,
      p_season_start: values.seasonStart,
      p_season_end: values.seasonEnd,
      p_total_charge: parseCharge(values.totalCharge),
      p_charge_per_person: parseCharge(values.chargePerPerson),
      p_member_ids: memberIds,
    });
    if (error) {
      logDevError(error);
      return { ok: false, kind: 'unknown' };
    }
    return { ok: true };
  } catch (e) {
    logDevError(e);
    return { ok: false, kind: 'network' };
  }
}
