import type { TeamSummary } from '../services/teams';

function seasonRank(season: string): number {
  return season === 'summer' ? 0 : 1;
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * My Teams order: year (latest first), season (summer before winter), weekday (Monday first),
 * start time (earlier first), then the most recently created first. Returns a new array.
 */
export function sortTeams<T extends TeamSummary>(teams: readonly T[]): T[] {
  return [...teams].sort(
    (a, b) =>
      b.year - a.year ||
      seasonRank(a.season) - seasonRank(b.season) ||
      a.weekday - b.weekday ||
      compareText(a.startTime, b.startTime) ||
      compareText(b.createdAt, a.createdAt),
  );
}
