import { buildMonthGrid, shiftMonth } from '../../../src/lib/calendarGrid';

/** Day numbers of a grid, week by week; blanks (days of other months) as null. */
const days = (grid: ReturnType<typeof buildMonthGrid>) => grid.map((week) => week.map((c) => (c ? c.day : null)));

describe('REQ-73: month grid layout (supports AC-1 and AC-5)', () => {
  it('AC-1: weeks have 7 columns and start on Monday (June 2026 starts on a Monday)', () => {
    const grid = buildMonthGrid(2026, 6, new Date(2026, 5, 15));
    expect(grid.every((w) => w.length === 7)).toBe(true);
    expect(days(grid)[0]).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(days(grid).at(-1)).toEqual([29, 30, null, null, null, null, null]);
    expect(grid).toHaveLength(5);
  });

  it('AC-1: a month starting on Sunday has six leading blanks (November 2026)', () => {
    const grid = buildMonthGrid(2026, 11, new Date(2026, 5, 15));
    expect(days(grid)[0]).toEqual([null, null, null, null, null, null, 1]);
    expect(days(grid).flat().filter((d) => d !== null)).toHaveLength(30);
  });

  it('AC-1: leap February 2028 has 29 days, non-leap February 2027 has 28', () => {
    const count = (y: number) => days(buildMonthGrid(y, 2, new Date(2026, 5, 15))).flat().filter((d) => d !== null).length;
    expect(count(2028)).toBe(29);
    expect(count(2027)).toBe(28);
    expect(count(2100)).toBe(28);
  });

  it('AC-1: a month can need six weeks (August 2026 starts on Saturday)', () => {
    const grid = buildMonthGrid(2026, 8, new Date(2026, 5, 15));
    expect(grid).toHaveLength(6);
    expect(days(grid)[0]).toEqual([null, null, null, null, null, 1, 2]);
    expect(days(grid).at(-1)?.[0]).toBe(31);
  });

  it('AC-1: only today is marked, and only in the month of today', () => {
    const today = new Date(2026, 5, 15);
    const marked = (y: number, m: number) =>
      buildMonthGrid(y, m, today)
        .flat()
        .filter((c) => c?.isToday)
        .map((c) => c?.day);
    expect(marked(2026, 6)).toEqual([15]);
    expect(marked(2026, 7)).toEqual([]);
    expect(marked(2025, 6)).toEqual([]);
  });
});

describe('REQ-73: shiftMonth (supports AC-5)', () => {
  it('AC-5: moves one month within a year', () => {
    expect(shiftMonth(2026, 6, 1)).toEqual({ year: 2026, month: 7 });
    expect(shiftMonth(2026, 6, -1)).toEqual({ year: 2026, month: 5 });
  });

  it('AC-5: crosses the year boundary in both directions', () => {
    expect(shiftMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
  });
});
