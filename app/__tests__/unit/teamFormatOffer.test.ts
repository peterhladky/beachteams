import { formatCharge, formatPlayDate } from '../../src/lib/teamFormat';

describe('offer formatting', () => {
  it('formats a play date with weekday and no time-zone shift', () => {
    expect(formatPlayDate('2026-06-22')).toBe('Mon 22.06.2026');
    expect(formatPlayDate('2026-06-28')).toBe('Sun 28.06.2026');
  });

  it('formats a charge with two decimals', () => {
    expect(formatCharge(12.5)).toBe('12.50 EUR');
    expect(formatCharge(5)).toBe('5.00 EUR');
  });
});
