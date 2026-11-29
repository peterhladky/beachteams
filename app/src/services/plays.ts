import { getSupabase } from '../lib/supabase';

export type Play = {
  id: string;
  startsAt: Date;
  lengthMinutes: number;
  venue: string;
  court: string;
};

type PlayRow = {
  id: string;
  starts_at: string;
  length_minutes: number;
  venue: string;
  court: number | string;
};

const DAY_MS = 24 * 60 * 60 * 1000;
export const WINDOW_DAYS = 21;
export const MAX_PLAYS = 50;

export async function fetchUpcomingPlays(now: Date = new Date()): Promise<Play[]> {
  const from = now.getTime();
  const to = from + WINDOW_DAYS * DAY_MS;

  const { data, error } = await getSupabase()
    .from('plays')
    .select('id,starts_at,length_minutes,venue,court')
    .gt('starts_at', now.toISOString())
    .lte('starts_at', new Date(to).toISOString())
    .order('starts_at', { ascending: true })
    .limit(MAX_PLAYS);
  if (error) throw new Error(error.message);

  return ((data ?? []) as PlayRow[])
    .map((row) => ({
      id: row.id,
      startsAt: new Date(row.starts_at),
      lengthMinutes: row.length_minutes,
      venue: row.venue,
      court: String(row.court),
    }))
    .filter((p) => p.startsAt.getTime() > from && p.startsAt.getTime() <= to)
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    .slice(0, MAX_PLAYS);
}
