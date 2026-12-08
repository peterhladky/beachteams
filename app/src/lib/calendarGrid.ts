export type DayCell = { day: number; isToday: boolean };

/** Weeks of exactly 7 entries, Monday first; `null` for days that belong to other months. `month` is 1-12. */
export function buildMonthGrid(year: number, month: number, today: Date): (DayCell | null)[][] {
  const daysInMonth = new Date(year, month, 0).getDate();
  const leading = (new Date(year, month - 1, 1).getDay() + 6) % 7; // Monday = 0
  const isTodayMonth = today.getFullYear() === year && today.getMonth() + 1 === month;
  const cells: (DayCell | null)[] = [];
  for (let i = 0; i < leading; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({ day, isToday: isTodayMonth && today.getDate() === day });
  }
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (DayCell | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** Moves a month (1-12) by `delta` months, crossing year boundaries. */
export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}
