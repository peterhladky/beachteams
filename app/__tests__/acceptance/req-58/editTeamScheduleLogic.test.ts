import { teamTexts } from '../../../src/constants/teamTexts';
import { validateSchedule, validateTeam, type TeamFormValues } from '../../../src/lib/teamValidation';
import { updateTeamDetails } from '../../../src/services/teams';
import { backend, ME, SOMEONE_ELSE, team } from '../../helpers/teamsMock';

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/teamsMock').backend.client,
}));

beforeEach(() => {
  backend.reset();
});

const GOOD = {
  weekday: 2,
  startTime: '19:00',
  endTime: '20:30',
  seasonStart: '2026-06-01',
  seasonEnd: '2026-10-31',
  totalCharge: '40',
  chargePerPerson: '8',
};

describe('REQ-58: Edit the schedule of an owned team in Manage Teams (logic)', () => {
  it('AC-5: validateSchedule accepts valid values and equal season dates, and rejects bad ordering', () => {
    expect(validateSchedule(GOOD)).toEqual({});
    expect(validateSchedule({ ...GOOD, seasonStart: '2026-06-01', seasonEnd: '2026-06-01' })).toEqual({});
    expect(validateSchedule({ ...GOOD, endTime: '19:00' }).endTime).toBe(teamTexts.errors.endBeforeStart);
    expect(validateSchedule({ ...GOOD, endTime: '18:59' }).endTime).toBe(teamTexts.errors.endBeforeStart);
    expect(validateSchedule({ ...GOOD, seasonEnd: '2026-05-31' }).seasonEnd).toBe(
      teamTexts.errors.seasonEndBeforeStart,
    );
  });

  it('AC-5: validateSchedule gives the same messages as validateTeam (Add Team)', () => {
    const bad = { ...GOOD, endTime: '18:00', seasonEnd: '2026-05-01' };
    const full: TeamFormValues = {
      season: 'summer',
      year: '2026',
      place: 'Slávia',
      court: '3',
      ...bad,
    };
    const add = validateTeam(full);
    const edit = validateSchedule(bad);
    expect(edit.endTime).toBe(add.endTime);
    expect(edit.seasonEnd).toBe(add.seasonEnd);
    expect(edit.endTime).toBeTruthy();
    expect(edit.seasonEnd).toBeTruthy();
  });

  it('AC-6: validateSchedule reports each missing value with the Add Team text', () => {
    const e = teamTexts.errors;
    const none = validateSchedule({ weekday: null, startTime: null, endTime: null, seasonStart: null, seasonEnd: null });
    expect(none).toEqual({
      weekday: e.weekday,
      startTime: e.startTime,
      endTime: e.endTime,
      seasonStart: e.seasonStart,
      seasonEnd: e.seasonEnd,
    });
    expect(validateSchedule({ ...GOOD, startTime: null }).startTime).toBe(e.startTime);
    expect(validateSchedule({ ...GOOD, weekday: null }).weekday).toBe(e.weekday);
  });

  it('AC-3: updateTeamDetails calls the server function with the team, the five schedule values and the two charges only (no owner id)', async () => {
    backend.seed(team({ id: 'a1', place: 'Slávia', court: '3' }));
    const result = await updateTeamDetails('a1', GOOD);
    expect(result.ok).toBe(true);
    const calls = backend.rpc.mock.calls.filter(([name]) => name === 'update_team_details');
    expect(calls).toHaveLength(1);
    const args = calls[0][1] as Record<string, unknown>;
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
    expect(args.p_charge_per_person).toBe(8);
  });

  it.each(['reject', 'error'] as const)(
    'AC-7: updateTeamDetails reports { ok: false } when saving fails (%s)',
    async (failure) => {
      backend.seed(team({ id: 'a1', place: 'Slávia', court: '3' }));
      backend.state.saveFails = failure;
      const result = await updateTeamDetails('a1', GOOD);
      expect(result.ok).toBe(false);
      expect(backend.state.teams[0].weekday).toBe(1);
    },
  );

  it('AC-8: when the server rejects a team I do not own, updateTeamDetails reports { ok: false } and its data stays unchanged', async () => {
    backend.seed(
      team({ id: 'p1', place: 'Patrónka', court: '2', owner_id: SOMEONE_ELSE, member_ids: [SOMEONE_ELSE, ME] }),
    );
    const result = await updateTeamDetails('p1', GOOD);
    expect(result.ok).toBe(false);
    expect(backend.state.teams[0]).toMatchObject({ weekday: 1, start_time: '18:00:00', end_time: '19:30:00' });
  });
});
