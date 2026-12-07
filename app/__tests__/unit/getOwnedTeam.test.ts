import { getOwnedTeam } from '../../src/services/teams';
import { backend, ME, SOMEONE_ELSE, team } from '../helpers/teamsMock';

jest.mock('../../src/lib/supabase', () => ({
  getSupabase: () => require('../helpers/teamsMock').backend.client,
}));

beforeEach(() => {
  backend.reset();
});

describe('getOwnedTeam', () => {
  it('returns my team with times trimmed to HH:MM', async () => {
    backend.seed(team({ id: 'a1', place: 'Slávia', court: '3', season_start: '2026-05-01', season_end: '2026-09-30' }));
    const result = await getOwnedTeam('a1');
    expect(result).toMatchObject({
      ok: true,
      team: { id: 'a1', schedule: { weekday: 1, startTime: '18:00', endTime: '19:30', seasonStart: '2026-05-01' } },
    });
  });

  it('does not return a team owned by somebody else', async () => {
    backend.seed(team({ id: 'p1', place: 'Patrónka', court: '2', owner_id: SOMEONE_ELSE, member_ids: [SOMEONE_ELSE, ME] }));
    expect(await getOwnedTeam('p1')).toEqual({ ok: false });
  });

  it('reports a failure without throwing', async () => {
    backend.seed(team({ id: 'a1', place: 'Slávia', court: '3' }));
    backend.state.listFails = 'reject';
    expect(await getOwnedTeam('a1')).toEqual({ ok: false });
  });
});
