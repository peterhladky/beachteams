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

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Local date as `YYYY-MM-DD`. */
export function toDateString(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** Moves a `YYYY-MM-DD` date by `delta` days, crossing month and year ends. */
export function shiftDate(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return toDateString(new Date(y, m - 1, d + delta));
}

/** Every day of a month (`month` is 1-12) as `YYYY-MM-DD`, in date order. */
export function daysOfMonth(year: number, month: number): string[] {
  const count = new Date(year, month, 0).getDate();
  return Array.from({ length: count }, (_, i) => `${year}-${pad2(month)}-${pad2(i + 1)}`);
}

/** Plays ordered by start time, then end time, then place and court. Returns a new array. */
export function sortPlays<T extends { startTime: string; endTime: string; place: string; court: string }>(
  plays: T[],
): T[] {
  return [...plays].sort(
    (a, b) =>
      a.startTime.localeCompare(b.startTime) ||
      a.endTime.localeCompare(b.endTime) ||
      a.place.localeCompare(b.place) ||
      a.court.localeCompare(b.court),
  );
}

/** Moves a month (1-12) by `delta` months, crossing year boundaries. */
export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}
