export type RegistrationRequest = {
  username: string;
  email: string;
  phone: string;
  password: string;
};

export type RegistrationResult =
  | { ok: true }
  | { ok: false; kind: 'username_taken' | 'email_taken' | 'network' | 'unknown' };

/** Development only: logs the error code and message. Never the password, e-mail or phone number. */
function logDevError(err: unknown): void {
  if (!__DEV__) return;
  const { code, message } = (err ?? {}) as { code?: unknown; message?: unknown };
  console.warn('[registration] failed', { code: code ?? null, message: message ?? String(err) });
}

/** Creates the account. The password is only passed to Supabase Auth and never logged. */
export async function registerMember(input: RegistrationRequest): Promise<RegistrationResult> {
  try {
    // Loaded on first use: Expo Router loads every route file at startup, and the Supabase
    // client (with AsyncStorage and the URL polyfill) must not be able to stop the app from opening.
    const { getSupabase } = require('../lib/supabase') as typeof import('../lib/supabase');
    const supabase = getSupabase();

    const check = await supabase.rpc('username_available', { name: input.username });
    if (check.error) {
      logDevError(check.error);
      return { ok: false, kind: 'unknown' };
    }
    if (check.data === false) return { ok: false, kind: 'username_taken' };

    const { data, error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        data: { username: input.username, phone: input.phone, consent: true },
      },
    });
    if (error) {
      logDevError(error);
      return { ok: false, kind: 'unknown' };
    }

    // With e-mail confirmation on, an already registered e-mail returns a user without identities.
    if (data.user && data.user.identities?.length === 0) return { ok: false, kind: 'email_taken' };
    return { ok: true };
  } catch (e) {
    logDevError(e);
    return { ok: false, kind: 'network' };
  }
}
