import type { ExternalPlayer } from '../lib/externalPlayerValidation';
import { sortTeams } from '../lib/teamSort';
import { parseCharge, type TeamEditValues, type TeamFormValues } from '../lib/teamValidation';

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

/** A team as listed on My Teams: the summary plus whether it is still active. */
export type ListedTeam = TeamSummary & { active: boolean };

export type ListTeamsResult = { ok: true; teams: ListedTeam[] } | { ok: false };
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
  active: boolean;
  team_members: { count: number }[] | null;
  team_external_players: { count: number }[] | null;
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
 * Teams the logged-in member belongs to, in My Teams order (see sortTeams). Only active teams,
 * unless `includeInactive` is set. Row Level Security decides which rows are visible.
 * The owner id is only used to set `isOwner`.
 */
export async function listMyTeams(options?: { includeInactive?: boolean }): Promise<ListTeamsResult> {
  try {
    const supabase = client();
    const query = supabase
      .from('teams')
      .select('id, season, year, place, court, weekday, start_time, end_time, created_at, owner_id, active, team_members(count), team_external_players(count)');
    const { data, error } = await (options?.includeInactive === true ? query : query.eq('active', true));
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
          players: (row.team_members?.[0]?.count ?? 1) + (row.team_external_players?.[0]?.count ?? 0),
          isOwner: userId !== undefined && row.owner_id === userId,
          createdAt: row.created_at,
          active: row.active,
        })),
      ),
    };
  } catch (e) {
    logDevError(e);
    return { ok: false };
  }
}

export type OwnedTeam = ListedTeam;
export type ListOwnedTeamsResult = { ok: true; teams: OwnedTeam[] } | { ok: false };
export type SetTeamActiveResult = { ok: true } | { ok: false };

type OwnedTeamRow = Omit<TeamRow, 'owner_id' | 'team_members' | 'team_external_players'> & { active: boolean };

/** Teams the logged-in member owns, active and inactive, in My Teams order. */
export async function listOwnedTeams(): Promise<ListOwnedTeamsResult> {
  try {
    const supabase = client();
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user.id;
    if (!userId) return { ok: false };
    const { data, error } = await supabase
      .from('teams')
      .select('id, season, year, place, court, weekday, start_time, end_time, created_at, active')
      .eq('owner_id', userId);
    if (error) {
      logDevError(error);
      return { ok: false };
    }
    const rows = (data ?? []) as unknown as OwnedTeamRow[];
    const sorted = sortTeams(
      rows.map((row) => ({
        id: row.id,
        season: row.season,
        year: row.year,
        place: row.place,
        court: row.court,
        weekday: row.weekday,
        startTime: row.start_time,
        endTime: row.end_time,
        players: 0,
        isOwner: true,
        createdAt: row.created_at,
        active: row.active,
      })),
    );
    return { ok: true, teams: sorted };
  } catch (e) {
    logDevError(e);
    return { ok: false };
  }
}

/** Switches the active flag of a team. The server only allows the owner; the app sends the team and the flag only. */
export async function setTeamActive(teamId: string, active: boolean): Promise<SetTeamActiveResult> {
  try {
    const { error } = await client().rpc('set_team_active', { p_team: teamId, p_active: active });
    if (error) {
      logDevError(error);
      return { ok: false };
    }
    return { ok: true };
  } catch (e) {
    logDevError(e);
    return { ok: false };
  }
}

export type EditableTeam = {
  id: string;
  season: string;
  year: number;
  place: string;
  court: string;
  schedule: {
    weekday: number;
    startTime: string;
    endTime: string;
    seasonStart: string;
    seasonEnd: string;
    totalCharge: string;
    chargePerPerson: string;
  };
};
export type GetOwnedTeamResult = { ok: true; team: EditableTeam } | { ok: false };
export type UpdateDetailsResult = { ok: true } | { ok: false };

type EditableTeamRow = {
  id: string;
  season: string;
  year: number;
  place: string;
  court: string;
  weekday: number;
  start_time: string;
  end_time: string;
  season_start: string;
  season_end: string;
  total_charge: number | string | null;
  charge_per_person: number | string | null;
};

function chargeText(value: number | string | null): string {
  return value === null || value === undefined ? '' : String(value);
}

/** One team I own, for the edit screen. Times come back as "HH:MM:SS" and are trimmed to "HH:MM". */
export async function getOwnedTeam(teamId: string): Promise<GetOwnedTeamResult> {
  try {
    const supabase = client();
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user.id;
    if (!userId) return { ok: false };
    const { data, error } = await supabase
      .from('teams')
      .select('id, season, year, place, court, weekday, start_time, end_time, season_start, season_end, total_charge, charge_per_person')
      .eq('id', teamId)
      .eq('owner_id', userId)
      .maybeSingle();
    if (error || !data) {
      if (error) logDevError(error);
      return { ok: false };
    }
    const row = data as unknown as EditableTeamRow;
    return {
      ok: true,
      team: {
        id: row.id,
        season: row.season,
        year: row.year,
        place: row.place,
        court: row.court,
        schedule: {
          weekday: row.weekday,
          startTime: row.start_time.slice(0, 5),
          endTime: row.end_time.slice(0, 5),
          seasonStart: row.season_start,
          seasonEnd: row.season_end,
          totalCharge: chargeText(row.total_charge),
          chargePerPerson: chargeText(row.charge_per_person),
        },
      },
    };
  } catch (e) {
    logDevError(e);
    return { ok: false };
  }
}

/** Changes the schedule and the two charges of a team. The server only allows the owner; the app sends no owner id. */
export async function updateTeamDetails(teamId: string, values: TeamEditValues): Promise<UpdateDetailsResult> {
  try {
    const { error } = await client().rpc('update_team_details', {
      p_team: teamId,
      p_weekday: values.weekday,
      p_start_time: values.startTime,
      p_end_time: values.endTime,
      p_season_start: values.seasonStart,
      p_season_end: values.seasonEnd,
      p_total_charge: parseCharge(values.totalCharge),
      p_charge_per_person: parseCharge(values.chargePerPerson),
    });
    if (error) {
      logDevError(error);
      return { ok: false };
    }
    return { ok: true };
  } catch (e) {
    logDevError(e);
    return { ok: false };
  }
}

export type TeamPlayer = { username: string; isOwner: boolean; isExternal: boolean; contact: string | null };
export type ListPlayersResult = { ok: true; players: TeamPlayer[] } | { ok: false };

type ExternalRow = {
  name: string;
  team_external_contacts: { kind: string; value: string } | { kind: string; value: string }[] | null;
};

/**
 * One team's players: registered ones first (owner first), then external players by name.
 * The server returns the contact of an external player only to the team owner; for everybody else it is null.
 */
export async function listTeamPlayers(teamId: string): Promise<ListPlayersResult> {
  try {
    const supabase = client();
    const { data, error } = await supabase.rpc('team_players', { p_team: teamId });
    if (error) {
      logDevError(error);
      return { ok: false };
    }
    const { data: externalData, error: externalError } = await supabase
      .from('team_external_players')
      .select('name, team_external_contacts(kind, value)')
      .eq('team_id', teamId);
    if (externalError) {
      logDevError(externalError);
      return { ok: false };
    }
    const rows = (data ?? []) as { username: string; role: string }[];
    const externals = ((externalData ?? []) as unknown as ExternalRow[])
      .map((row) => {
        const embedded = Array.isArray(row.team_external_contacts)
          ? row.team_external_contacts[0]
          : row.team_external_contacts;
        return { username: row.name, isOwner: false, isExternal: true, contact: embedded?.value ?? null };
      })
      .sort((a, b) => a.username.toLowerCase().localeCompare(b.username.toLowerCase()));
    return {
      ok: true,
      players: [
        ...rows.map((row) => ({
          username: row.username,
          isOwner: row.role === 'owner',
          isExternal: false,
          contact: null,
        })),
        ...externals,
      ],
    };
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
 * Finds app users that can be added to one team I own. The server also hides the owner and current members;
 * it returns id and username only.
 */
export async function searchTeamCandidates(
  teamId: string,
  query: string,
  excludeIds: string[],
): Promise<SearchMembersResult> {
  try {
    const { data, error } = await client().rpc('search_team_candidates', {
      p_team: teamId,
      p_query: query,
      p_exclude: excludeIds,
    });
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

export type AddTeamMembersResult = { ok: true } | { ok: false };

/** Adds the chosen people to a team. The server only allows the owner and fixes the role; the app sends team and ids only. */
export async function addTeamMembers(teamId: string, memberIds: string[]): Promise<AddTeamMembersResult> {
  try {
    const { error } = await client().rpc('add_team_members', { p_team: teamId, p_member_ids: memberIds });
    if (error) {
      logDevError(error);
      return { ok: false };
    }
    return { ok: true };
  } catch (e) {
    logDevError(e);
    return { ok: false };
  }
}

export type RosterEntry = { id: string; kind: 'user' | 'external'; name: string; isOwner: boolean };
export type TeamRosterResult = { ok: true; roster: RosterEntry[] } | { ok: false };

/** Current members of a team I own (ids, kind and name only; no contact details). */
export async function getTeamRoster(teamId: string): Promise<TeamRosterResult> {
  try {
    const { data, error } = await client().rpc('team_roster', { p_team: teamId });
    if (error) {
      logDevError(error);
      return { ok: false };
    }
    const rows = (data ?? []) as { id: string; kind: string; name: string; is_owner: boolean }[];
    return {
      ok: true,
      roster: rows.map((row) => ({
        id: row.id,
        kind: row.kind === 'external' ? 'external' : 'user',
        name: row.name,
        isOwner: row.is_owner === true,
      })),
    };
  } catch (e) {
    logDevError(e);
    return { ok: false };
  }
}

export type TeamMemberChanges = { add: string[]; removeUsers: string[]; removeExternal: string[] };

/** Adds and removes members in one request. The server only allows the owner and never removes the owner. */
export async function updateTeamMembers(teamId: string, changes: TeamMemberChanges): Promise<AddTeamMembersResult> {
  try {
    const { error } = await client().rpc('update_team_members', {
      p_team: teamId,
      p_add: changes.add,
      p_remove_users: changes.removeUsers,
      p_remove_external: changes.removeExternal,
    });
    if (error) {
      logDevError(error);
      return { ok: false };
    }
    return { ok: true };
  } catch (e) {
    logDevError(e);
    return { ok: false };
  }
}

/**
 * Saves a team with its members and external players. The owner and the member role are set by the
 * database function; the app sends only the ids of the chosen members and the external players list.
 */
export async function createTeam(
  values: TeamFormValues,
  memberIds: string[],
  externalPlayers: ExternalPlayer[],
): Promise<CreateTeamResult> {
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
      p_external: externalPlayers.map((p) => ({ name: p.name, kind: p.kind, contact: p.contact })),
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
