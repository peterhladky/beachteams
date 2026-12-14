import {
  changeMyPassword,
  updateMyLanguage,
  updateMyUsername,
} from '../../../src/services/profile';

// Mock the Supabase client at the module boundary: no network.
const mockRpc = jest.fn();
const mockUpdateUser = jest.fn();
jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => ({ rpc: mockRpc, auth: { updateUser: mockUpdateUser } }),
}));

const SECRET = 'Sandy#Beach1';

beforeEach(() => {
  mockRpc.mockReset();
  mockUpdateUser.mockReset();
  mockRpc.mockResolvedValue({ data: null, error: null });
  mockUpdateUser.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('REQ-106: Edit display name, language and password on My profile (service)', () => {
  it('AC-3: updateMyUsername calls the owner-only function update_my_username with the name only', async () => {
    const result = await updateMyUsername('Anna_Sun');
    expect(result).toEqual({ ok: true });
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledWith('update_my_username', { p_name: 'Anna_Sun' });
    expect(mockUpdateUser).not.toHaveBeenCalled();
  });

  it('AC-4: updateMyUsername maps the unique-violation code 23505 to username_taken', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { code: '23505', message: 'username taken' } });
    expect(await updateMyUsername('Bob_B')).toEqual({ ok: false, kind: 'username_taken' });
  });

  it('AC-8: updateMyUsername reports any other error or a thrown error as a failure that is not "taken"', async () => {
    mockRpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST000', message: 'down' } });
    const server = await updateMyUsername('Anna_Sun');
    expect(server.ok).toBe(false);
    expect(server).not.toEqual({ ok: false, kind: 'username_taken' });

    mockRpc.mockRejectedValueOnce(new TypeError('Network request failed'));
    const offline = await updateMyUsername('Anna_Sun');
    expect(offline.ok).toBe(false);
    expect(offline).not.toEqual({ ok: false, kind: 'username_taken' });
  });

  it('AC-5: updateMyLanguage calls the owner-only function update_my_language with the language code', async () => {
    expect(await updateMyLanguage('sk')).toEqual({ ok: true });
    expect(mockRpc).toHaveBeenCalledWith('update_my_language', { p_language: 'sk' });
    expect(await updateMyLanguage('en')).toEqual({ ok: true });
    expect(mockRpc).toHaveBeenLastCalledWith('update_my_language', { p_language: 'en' });
  });

  it('AC-8: updateMyLanguage reports a failure for an error or a thrown error', async () => {
    mockRpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST000', message: 'down' } });
    expect((await updateMyLanguage('sk')).ok).toBe(false);
    mockRpc.mockRejectedValueOnce(new TypeError('Network request failed'));
    expect((await updateMyLanguage('sk')).ok).toBe(false);
  });

  it('AC-6: changeMyPassword changes the password only through Supabase Auth updateUser and calls no table or function', async () => {
    expect(await changeMyPassword(SECRET)).toEqual({ ok: true });
    expect(mockUpdateUser).toHaveBeenCalledTimes(1);
    expect(mockUpdateUser).toHaveBeenCalledWith({ password: SECRET });
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('AC-8: changeMyPassword reports a failure without the password in the result or in the logs', async () => {
    const logs = [
      jest.spyOn(console, 'log').mockImplementation(() => undefined),
      jest.spyOn(console, 'warn').mockImplementation(() => undefined),
      jest.spyOn(console, 'error').mockImplementation(() => undefined),
    ];
    mockUpdateUser.mockResolvedValueOnce({ data: { user: null }, error: { code: 'weak_password', message: 'too weak' } });
    const failed = await changeMyPassword(SECRET);
    mockUpdateUser.mockRejectedValueOnce(new TypeError('Network request failed'));
    const offline = await changeMyPassword(SECRET);

    expect(failed.ok).toBe(false);
    expect(offline.ok).toBe(false);
    expect(JSON.stringify([failed, offline])).not.toContain(SECRET);
    for (const spy of logs) {
      expect(JSON.stringify(spy.mock.calls)).not.toContain(SECRET);
    }
  });
});
