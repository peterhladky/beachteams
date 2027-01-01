import { formatSeasonLong, formatWeekdayLong } from '../../src/lib/teamFormat';

describe('long season and weekday names', () => {
  it('writes the season with its full year', () => {
    expect(formatSeasonLong('summer', 2026)).toBe('Summer 2026');
    expect(formatSeasonLong('winter', 2025, 'sk')).toBe('Zima 2025');
  });

  it('writes the full weekday name', () => {
    expect(formatWeekdayLong(1)).toBe('Monday');
    expect(formatWeekdayLong(3, 'sk')).toBe('streda');
  });
});
