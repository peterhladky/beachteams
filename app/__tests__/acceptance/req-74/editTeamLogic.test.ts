import { teamTexts } from '../../../src/constants/teamTexts';
import { validateTeam, validateTeamEdit, type TeamEditValues, type TeamFormValues } from '../../../src/lib/teamValidation';
import { getOwnedTeam, updateTeamDetails } from '../../../src/services/teams';
import { backend, ME, SOMEONE_ELSE, team } from '../../helpers/teamsMock';

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/teamsMock').backend.client,
}));

beforeEach(() => {
  backend.reset();
});

const GOOD: TeamEditValues = {
  weekday: 2,
  startTime: '19:00',
  endTime: '20:30',
  seasonStart: '2026-06-01',
  seasonEnd: '2026-10-31',
  totalCharge: '40',
  chargePerPerson: '8,50',
};

const detailCalls = () => backend.rpc.mock.calls.filter(([name]) => name === 'update_team_details');

describe('REQ-74: Edit team data and members on one Edit team screen (logic)', () => {
  it('AC-7: validateTeamEdit accepts valid values, equal season dates and empty charges', () => {
    expect(validateTeamEdit(GOOD)).toEqual({});
    expect(validateTeamEdit({ ...GOOD, seasonStart: '2026-06-01', seasonEnd: '2026-06-01' })).toEqual({});
    expect(validateTeamEdit({ ...GOOD, totalCharge: '', chargePerPerson: '' })).toEqual({});
    expect(validateTeamEdit({ ...GOOD, totalCharge: '0', chargePerPerson: '12.5' })).toEqual({});
  });

  it('AC-7: validateTeamEdit rejects an end time that is not after the start time and a season end before the start', () => {
    const e = teamTexts.errors;
    expect(validateTeamEdit({ ...GOOD, endTime: '19:00' }).endTime).toBe(e.endBeforeStart);
    expect(validateTeamEdit({ ...GOOD, endTime: '18:59' }).endTime).toBe(e.endBeforeStart);
    expect(validateTeamEdit({ ...GOOD, seasonEnd: '2026-05-31' }).seasonEnd).toBe(e.seasonEndBeforeStart);
  });

  it('AC-7: validateTeamEdit reports each missing required value with the Add Team text', () => {
    const e = teamTexts.errors;
    const none = validateTeamEdit({
      ...GOOD,
      weekday: null,
      startTime: null,
      endTime: null,
      seasonStart: null,
      seasonEnd: null,
    });
    expect(none).toMatchObject({
      weekday: e.weekday,
      startTime: e.startTime,
      endTime: e.endTime,
      seasonStart: e.seasonStart,
      seasonEnd: e.seasonEnd,
    });
  });

  it.each(['-5', '-0.01', 'abc', '12.345', '1e3', '5 0'])(
    'AC-7: validateTeamEdit rejects the charge "%s" for both charge fields',
    (text) => {
      const e = teamTexts.errors;
      expect(validateTeamEdit({ ...GOOD, totalCharge: text }).totalCharge).toBe(e.chargeInvalid);
      expect(validateTeamEdit({ ...GOOD, chargePerPerson: text }).chargePerPerson).toBe(e.chargeInvalid);
    },
  );

  it('AC-7: validateTeamEdit gives the same messages as validateTeam (Add Team)', () => {
    const bad = { ...GOOD, endTime: '18:00', seasonEnd: '2026-05-01', totalCharge: 'x', chargePerPerson: '-1' };
    const full: TeamFormValues = { season: 'summer', year: '2026', place: 'Slávia', court: '3', ...bad };
    const add = validateTeam(full);
    const edit = validateTeamEdit(bad);
    for (const field of ['endTime', 'seasonEnd', 'totalCharge', 'chargePerPerson'] as const) {
      expect(edit[field]).toBeTruthy();
      expect(edit[field]).toBe(add[field]);
    }
  });

  it('AC-3: validateTeamEdit does not ask for season, year or place', () => {
    const errors = validateTeamEdit(GOOD) as Record<string, unknown>;
    for (const field of ['season', 'year', 'place', 'court']) expect(errors[field]).toBeUndefined();
  });

  it('AC-6: updateTeamDetails calls the server function with the team, the five schedule values and the two charges (no owner id)', async () => {
    backend.seed(team({ id: 'a1', place: 'Slávia', court: '3' }));
    const result = await updateTeamDetails('a1', GOOD);
    expect(result.ok).toBe(true);
    expect(detailCalls()).toHaveLength(1);
    const args = detailCalls()[0][1] as Record<string, unknown>;
    expect(Object.keys(args).sort()).toEqual([
      'p_charge_per_person',
      'p_end_time',
      'p_season_end',
      'p_season_start',
      'p_start_time',
      'p_team',
      'p_total_charge',
      'p_weekday',
    ]);
    expect(args.p_team).toBe('a1');
    expect(Number(args.p_weekday)).toBe(2);
    expect(String(args.p_start_time)).toMatch(/^19:00(:00)?$/);
    expect(String(args.p_end_time)).toMatch(/^20:30(:00)?$/);
    expect(args.p_season_start).toBe('2026-06-01');
    expect(args.p_season_end).toBe('2026-10-31');
    expect(args.p_total_charge).toBe(40);
    expect(args.p_charge_per_person).toBe(8.5);
    // Season, year, place and court are not part of the request, so they cannot change.
    expect(backend.state.teams[0]).toMatchObject({ place: 'Slávia', court: '3', season: 'summer', year: 2026, active: true });
  });

  it('AC-6: updateTeamDetails sends empty charges as null', async () => {
    backend.seed(team({ id: 'a1', place: 'Slávia', court: '3', total_charge: 40, charge_per_person: 8 }));
    const result = await updateTeamDetails('a1', { ...GOOD, totalCharge: '', chargePerPerson: '  ' });
    expect(result.ok).toBe(true);
    const args = detailCalls()[0][1] as Record<string, unknown>;
    expect(args.p_total_charge).toBeNull();
    expect(args.p_charge_per_person).toBeNull();
  });

  it.each(['reject', 'error'] as const)(
    'AC-8: updateTeamDetails reports { ok: false } when saving fails (%s)',
    async (failure) => {
      backend.seed(team({ id: 'a1', place: 'Slávia', court: '3' }));
      backend.state.detailsFails = failure;
      expect(await updateTeamDetails('a1', GOOD)).toEqual({ ok: false });
      expect(backend.state.teams[0].weekday).toBe(1);
    },
  );

  it('AC-6: when the server rejects a team I do not own, updateTeamDetails reports { ok: false } and its data stays unchanged', async () => {
    backend.seed(
      team({ id: 'p1', place: 'Patrónka', court: '2', owner_id: SOMEONE_ELSE, member_ids: [SOMEONE_ELSE, ME] }),
    );
    expect(await updateTeamDetails('p1', GOOD)).toEqual({ ok: false });
    expect(backend.state.teams[0]).toMatchObject({ weekday: 1, start_time: '18:00:00', end_time: '19:30:00' });
  });

  it('AC-1: getOwnedTeam returns the charges as text next to the schedule values', async () => {
    backend.seed(
      team({
        id: 'a1',
        place: 'Slávia',
        court: '3',
        season_start: '2026-05-01',
        season_end: '2026-09-30',
        total_charge: 40,
        charge_per_person: 8.5,
      }),
    );
    const result = await getOwnedTeam('a1');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { schedule } = result.team;
    expect(schedule).toMatchObject({ weekday: 1, startTime: '18:00', endTime: '19:30', seasonStart: '2026-05-01' });
    expect(typeof schedule.totalCharge).toBe('string');
    expect(typeof schedule.chargePerPerson).toBe('string');
    expect(Number(schedule.totalCharge.replace(',', '.'))).toBe(40);
    expect(Number(schedule.chargePerPerson.replace(',', '.'))).toBe(8.5);
  });

  it('AC-1: getOwnedTeam returns empty text for charges that are not set', async () => {
    backend.seed(team({ id: 'a1', place: 'Slávia', court: '3', total_charge: null, charge_per_person: null }));
    const result = await getOwnedTeam('a1');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.team.schedule.totalCharge).toBe('');
    expect(result.team.schedule.chargePerPerson).toBe('');
  });
});
