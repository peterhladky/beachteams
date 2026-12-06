import { sortTeams } from '../../../src/lib/teamSort';

type Sortable = Parameters<typeof sortTeams>[0][number];

function t(id: string, over: Partial<Sortable> = {}): Sortable {
  return {
    id,
    season: 'summer',
    year: 2026,
    place: 'P',
    court: '1',
    weekday: 1,
    startTime: '18:00:00',
    endTime: '19:30:00',
    players: 1,
    isOwner: true,
    createdAt: '2026-03-01T10:00:00.000Z',
    ...over,
  };
}

const ids = (teams: Sortable[]) => teams.map((x) => x.id);

describe('REQ-39: sortTeams (pure ordering)', () => {
  it('AC-1: year latest first, then summer before winter, then Monday first, then earlier start time', () => {
    const input = [
      t('a', { year: 2025 }),
      t('b', { year: 2026, season: 'winter' }),
      t('c', { year: 2026, weekday: 4 }),
      t('d', { year: 2026, weekday: 2, startTime: '20:00:00' }),
      t('e', { year: 2026, weekday: 2, startTime: '09:15:00' }),
    ];
    expect(ids(sortTeams(input))).toEqual(['e', 'd', 'c', 'b', 'a']);
  });

  it('AC-1: start times are compared as clock times (09:15 is earlier than 18:00)', () => {
    expect(ids(sortTeams([t('late', { startTime: '18:00:00' }), t('early', { startTime: '09:15:00' })]))).toEqual([
      'early',
      'late',
    ]);
  });

  it('AC-2: full ties are broken by the most recently created first', () => {
    const input = [
      t('old', { createdAt: '2026-01-01T00:00:00.000Z' }),
      t('new', { createdAt: '2026-06-01T00:00:00.000Z' }),
      t('mid', { createdAt: '2026-03-01T00:00:00.000Z' }),
    ];
    expect(ids(sortTeams(input))).toEqual(['new', 'mid', 'old']);
  });

  it('AC-1: returns a new array and does not change the input', () => {
    const input = [t('a', { year: 2024 }), t('b', { year: 2026 })];
    const copy = [...input];
    const out = sortTeams(input);
    expect(out).not.toBe(input);
    expect(input).toEqual(copy);
    expect(ids(out)).toEqual(['b', 'a']);
  });
});
