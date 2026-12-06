import { backend } from '../helpers/teamsMock';

jest.mock('../../src/lib/supabase', () => ({
  getSupabase: () => require('../helpers/teamsMock').backend.client,
}));

import { searchMembers } from '../../src/services/teams';

beforeEach(() => {
  backend.reset();
  backend.state.directory = [{ id: 'u-anna', username: 'Anna' }];
});

describe('searchMembers', () => {
  it('maps rows to id and username and sends the query and exclude list', async () => {
    const result = await searchMembers('an', ['x']);
    expect(result).toEqual({ ok: true, members: [{ id: 'u-anna', username: 'Anna' }] });
    expect(backend.rpc).toHaveBeenCalledWith('search_members', { p_query: 'an', p_exclude: ['x'] });
  });

  it('returns ok:false on a server error', async () => {
    backend.state.searchFails = 'error';
    expect(await searchMembers('an', [])).toEqual({ ok: false });
  });

  it('returns ok:false when the network fails', async () => {
    backend.state.searchFails = 'reject';
    expect(await searchMembers('an', [])).toEqual({ ok: false });
  });
});
