/**
 * Fake of the parts of `supabase.auth` used by the log-in / log-out feature (REQ-26).
 * No network. Deterministic. Use via:
 *
 *   const mockAuth = createAuthMock();
 *   jest.mock('../../../src/lib/supabase', () => ({ getSupabase: () => ({ auth: mockAuth }) }));
 */
export type FakeSession = { access_token: string; user: { id: string; email: string } };
export type AuthListener = (event: string, session: FakeSession | null) => void;

export const FAKE_SESSION: FakeSession = {
  access_token: 'test-access-token',
  user: { id: 'user-1', email: 'member@example.com' },
};

type SignInResult = {
  data: { session: FakeSession | null; user: FakeSession['user'] | null };
  error: { name: string; code: string; status: number; message: string } | null;
};

export function createAuthMock(initialSession: FakeSession | null = null) {
  let session: FakeSession | null = initialSession;
  const listeners = new Set<AuthListener>();

  const emit = (event: string) => {
    listeners.forEach((cb) => cb(event, session));
  };

  const mock = {
    getSession: jest.fn(async () => ({ data: { session }, error: null })),
    onAuthStateChange: jest.fn((cb: AuthListener) => {
      listeners.add(cb);
      return { data: { subscription: { unsubscribe: jest.fn(() => listeners.delete(cb)) } } };
    }),
    // Default: sign-in succeeds, the session becomes active and listeners are told.
    signInWithPassword: jest.fn(async (_credentials: { email: string; password: string }): Promise<SignInResult> => {
      session = FAKE_SESSION;
      emit('SIGNED_IN');
      return { data: { session, user: FAKE_SESSION.user }, error: null };
    }),
    signOut: jest.fn(async (_options?: { scope?: string }) => {
      session = null;
      emit('SIGNED_OUT');
      return { error: null };
    }),
    /** Test helper: set the saved session before the app starts. */
    __setSession(next: FakeSession | null) {
      session = next;
    },
  };
  return mock;
}

export type AuthMock = ReturnType<typeof createAuthMock>;

/** What supabase-js resolves with when the credentials are rejected. */
export function authError(code: string, status = 400) {
  return {
    data: { session: null, user: null },
    error: { name: 'AuthApiError', code, status, message: `internal: ${code}` },
  };
}
