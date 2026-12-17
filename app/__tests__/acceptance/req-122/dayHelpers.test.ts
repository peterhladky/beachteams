import { shiftDate, sortPlays, toDateString } from '../../../src/lib/calendarGrid';
import type { Play } from '../../../src/services/plays';

const play = (over: Partial<Play>): Play => ({
  date: '2026-06-15',
  teamId: 't',
  place: 'Alpha',
  court: '1',
  startTime: '18:00',
  endTime: '19:00',
  ...over,
});

describe('REQ-122: day helpers in lib/calendarGrid', () => {
  it('AC-7: shiftDate moves a YYYY-MM-DD date by whole days across month and year ends', () => {
    expect(shiftDate('2026-06-15', 1)).toBe('2026-06-16');
    expect(shiftDate('2026-06-30', 1)).toBe('2026-07-01');
    expect(shiftDate('2026-07-01', -1)).toBe('2026-06-30');
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDate('2027-01-01', -1)).toBe('2026-12-31');
    expect(shiftDate('2028-02-28', 1)).toBe('2028-02-29'); // leap year
    expect(shiftDate('2027-02-28', 1)).toBe('2027-03-01');
    expect(shiftDate('2026-06-15', 0)).toBe('2026-06-15');
  });

  it('AC-7: toDateString formats a Date as zero-padded YYYY-MM-DD in local time', () => {
    expect(toDateString(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
    expect(toDateString(new Date(2026, 11, 31, 0, 5))).toBe('2026-12-31');
  });

  it('AC-4: sortPlays orders by start time, then end time, earliest first, without changing the input', () => {
    const a = play({ teamId: 'a', place: 'Alpha', startTime: '18:00', endTime: '19:30' });
    const b = play({ teamId: 'b', place: 'Bravo', startTime: '09:00', endTime: '10:15' });
    const c = play({ teamId: 'c', place: 'Charlie', startTime: '18:00', endTime: '18:45' });
    const input = [a, b, c];
    const sorted = sortPlays(input);
    expect(sorted.map((p) => p.teamId)).toEqual(['b', 'c', 'a']);
    expect(input.map((p) => p.teamId)).toEqual(['a', 'b', 'c']);
  });
});
