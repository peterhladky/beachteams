import { formatPlayers, formatSeason, formatTimeRange, formatWeekday } from '../../src/lib/teamFormat';
import { parseCharge, validateTeam, type TeamFormValues } from '../../src/lib/teamValidation';

const VALID: TeamFormValues = {
  season: 'summer',
  year: '2026',
  place: 'Slávia',
  court: '3',
  weekday: 1,
  startTime: '18:00',
  endTime: '19:30',
  seasonStart: '2026-05-01',
  seasonEnd: '2026-09-30',
  totalCharge: '',
  chargePerPerson: '',
};

describe('validateTeam', () => {
  it('accepts valid values with empty charges', () => {
    expect(validateTeam(VALID)).toEqual({});
  });

  it('accepts comma and dot decimals, rejects negative and 3 decimals', () => {
    expect(parseCharge('1,5')).toBe(1.5);
    expect(parseCharge('0')).toBe(0);
    expect(parseCharge('')).toBeNull();
    expect(parseCharge('-1')).toBeNaN();
    expect(parseCharge('1.234')).toBeNaN();
  });

  it('flags every missing required field', () => {
    const errors = validateTeam({
      ...VALID,
      season: null,
      year: '',
      place: ' ',
      court: '',
      weekday: null,
      startTime: null,
      endTime: null,
      seasonStart: null,
      seasonEnd: null,
    });
    expect(Object.keys(errors).sort()).toEqual(
      ['court', 'endTime', 'place', 'season', 'seasonEnd', 'seasonStart', 'startTime', 'weekday', 'year'].sort(),
    );
  });

  it('checks limits', () => {
    expect(validateTeam({ ...VALID, place: 'Beach Club' })).toEqual({});
    expect(validateTeam({ ...VALID, place: 'a b c' }).place).toBeDefined();
    expect(validateTeam({ ...VALID, court: '12' })).toEqual({});
    expect(validateTeam({ ...VALID, court: '123' }).court).toBeDefined();
    expect(validateTeam({ ...VALID, endTime: '18:00' }).endTime).toBeDefined();
    expect(validateTeam({ ...VALID, seasonEnd: '2026-05-01' })).toEqual({});
    expect(validateTeam({ ...VALID, seasonEnd: '2026-04-30' }).seasonEnd).toBeDefined();
  });
});

describe('team formatting', () => {
  it('formats the list texts', () => {
    expect(formatSeason('summer', 2026)).toBe('S/26');
    expect(formatSeason('winter', 2025)).toBe('W/25');
    expect(formatSeason('summer', 2026, 'en')).toBe('S/26');
    expect(formatSeason('winter', 2025, 'en')).toBe('W/25');
    expect(formatSeason('summer', 2026, 'sk')).toBe('L/26');
    expect(formatSeason('winter', 2025, 'sk')).toBe('Z/25');
    expect(formatWeekday(7)).toBe('Sun');
    expect(formatTimeRange('18:00:00', '19:30:00')).toBe('18:00 - 19:30');
    expect(formatPlayers(1)).toBe('1 player');
    expect(formatPlayers(2)).toBe('2 players');
  });
});
