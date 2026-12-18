import { daysOfMonth } from '../../../src/lib/calendarGrid';

describe('REQ-132: calendar helpers for the agenda', () => {
  it('AC-1: daysOfMonth lists every calendar day of a month as YYYY-MM-DD in date order', () => {
    const june = daysOfMonth(2026, 6);
    expect(june).toHaveLength(30);
    expect(june[0]).toBe('2026-06-01');
    expect(june[29]).toBe('2026-06-30');
    expect(daysOfMonth(2026, 7)).toHaveLength(31);
    expect(daysOfMonth(2026, 12).at(-1)).toBe('2026-12-31');
    expect(daysOfMonth(2027, 1)[0]).toBe('2027-01-01');
  });

  it('AC-3: daysOfMonth handles February in leap and normal years', () => {
    expect(daysOfMonth(2028, 2)).toHaveLength(29);
    expect(daysOfMonth(2028, 2).at(-1)).toBe('2028-02-29');
    expect(daysOfMonth(2027, 2)).toHaveLength(28);
    expect(daysOfMonth(2027, 2).at(-1)).toBe('2027-02-28');
  });
});
