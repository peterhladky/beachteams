import { backend, team } from '../helpers/teamsMock';
import { listMyTeams } from '../../src/services/teams';

jest.mock('../../src/lib/supabase', () => ({
  getSupabase: () => require('../helpers/teamsMock').backend.client,
}));

beforeEach(() => {
  backend.reset();
  backend.seed(team({ id: 'a1', place: 'Slavia', court: '3' }), team({ id: 'i1', place: 'Drazdiak', court: '1', active: false }));
});

describe('listMyTeams', () => {
  it('returns only active teams by default', async () => {
    const result = await listMyTeams();
    expect(result.ok && result.teams.map((t) => [t.id, t.active])).toEqual([['a1', true]]);
  });

  it('includes inactive teams, marked as inactive, when asked', async () => {
    const result = await listMyTeams({ includeInactive: true });
    expect(result.ok && result.teams.map((t) => [t.id, t.active]).sort()).toEqual([
      ['a1', true],
      ['i1', false],
    ]);
  });
});
