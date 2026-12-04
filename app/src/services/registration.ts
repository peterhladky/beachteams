export type RegistrationRequest = {
  username: string;
  email: string;
  phone: string;
  password: string;
};

export type RegistrationResult =
  | { ok: true }
  | { ok: false; kind: 'username_taken' | 'email_taken' | 'network' | 'unknown' };

/** Creates the account. The password is only passed to Supabase Auth and never logged. */
export async function registerMember(input: RegistrationRequest): Promise<RegistrationResult> {
  try {
    // Loaded on first use: Expo Router loads every route file at startup, and the Supabase
    // client (with AsyncStorage and the URL polyfill) must not be able to stop the app from opening.
    const { getSupabase } = await import('../lib/supabase');
    const supabase = getSupabase();

    const check = await supabase.rpc('username_available', { name: input.username });
    if (check.error) return { ok: false, kind: 'unknown' };
    if (check.data === false) return { ok: false, kind: 'username_taken' };

    const { data, error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        data: { username: input.username, phone: input.phone, consent: true },
      },
    });
    if (error) return { ok: false, kind: 'unknown' };

    // With e-mail confirmation on, an already registered e-mail returns a user without identities.
    if (data.user && data.user.identities?.length === 0) return { ok: false, kind: 'email_taken' };
    return { ok: true };
  } catch {
    return { ok: false, kind: 'network' };
  }
}
