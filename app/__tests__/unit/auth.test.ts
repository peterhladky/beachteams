import { signIn, signOut } from '../../src/services/auth';
import { authError, createAuthMock } from '../helpers/authMock';

const mockAuth = createAuthMock();
jest.mock('../../src/lib/supabase', () => ({
  getSupabase: () => ({ auth: mockAuth }),
}));

describe('auth service', () => {
  it('maps invalid_credentials and email_not_confirmed to the same result', async () => {
    mockAuth.signInWithPassword.mockResolvedValueOnce(authError('invalid_credentials'));
    const a = await signIn('a@example.com', 'x');
    mockAuth.signInWithPassword.mockResolvedValueOnce(authError('email_not_confirmed'));
    const b = await signIn('a@example.com', 'x');
    expect(a).toEqual({ ok: false, kind: 'credentials' });
    expect(b).toEqual(a);
  });

  it('maps server errors and thrown errors to network', async () => {
    mockAuth.signInWithPassword.mockResolvedValueOnce(authError('unexpected_failure', 500));
    expect(await signIn('a@example.com', 'x')).toEqual({ ok: false, kind: 'network' });
    mockAuth.signInWithPassword.mockRejectedValueOnce(new Error('Network request failed'));
    expect(await signIn('a@example.com', 'x')).toEqual({ ok: false, kind: 'network' });
  });

  it('falls back to a local sign-out when the normal one fails', async () => {
    mockAuth.signOut.mockClear();
    mockAuth.signOut.mockRejectedValueOnce(new Error('offline'));
    await signOut();
    expect(mockAuth.signOut).toHaveBeenCalledTimes(2);
    expect(mockAuth.signOut).toHaveBeenLastCalledWith({ scope: 'local' });
  });
});
