import { registerMember } from '../../src/services/registration';

const mockSignUp = jest.fn();
const mockRpc = jest.fn();
jest.mock('../../src/lib/supabase', () => ({
  getSupabase: () => ({ auth: { signUp: mockSignUp }, rpc: mockRpc }),
}));

const input = { username: 'anna_b', email: 'anna@example.com', phone: '+421900123456', password: 'Sandy#Beach1' };

beforeEach(() => {
  mockSignUp.mockReset();
  mockRpc.mockReset();
  mockRpc.mockResolvedValue({ data: true, error: null });
  mockSignUp.mockResolvedValue({ data: { user: { identities: [{}] } }, error: null });
});

describe('registerMember', () => {
  it('succeeds for a new member', async () => {
    expect(await registerMember(input)).toEqual({ ok: true });
  });

  it('reports a taken username without signing up', async () => {
    mockRpc.mockResolvedValue({ data: false, error: null });
    expect(await registerMember(input)).toEqual({ ok: false, kind: 'username_taken' });
    expect(mockSignUp).not.toHaveBeenCalled();
  });

  it('reports a taken e-mail when no identities are returned', async () => {
    mockSignUp.mockResolvedValue({ data: { user: { identities: [] } }, error: null });
    expect(await registerMember(input)).toEqual({ ok: false, kind: 'email_taken' });
  });

  it('reports thrown errors as network errors', async () => {
    mockSignUp.mockRejectedValue(new Error('Network request failed'));
    expect(await registerMember(input)).toEqual({ ok: false, kind: 'network' });
  });

  it('reports an error from the username check as unknown', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'x' } });
    expect(await registerMember(input)).toEqual({ ok: false, kind: 'unknown' });
  });
});
