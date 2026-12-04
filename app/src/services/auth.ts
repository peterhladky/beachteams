import type { Session } from '@supabase/supabase-js';

export type SignInResult = { ok: true } | { ok: false; kind: 'credentials' | 'network' };

/** Development only: logs the error code and message. Never the password or e-mail. */
function logDevError(err: unknown): void {
  if (!__DEV__) return;
  const { code, message } = (err ?? {}) as { code?: unknown; message?: unknown };
  console.warn('[auth] failed', { code: code ?? null, message: message ?? String(err) });
}

function getAuth() {
  // Loaded on first use, like registration.ts: the Supabase client must not be able to stop the app from opening.
  const { getSupabase } = require('../lib/supabase') as typeof import('../lib/supabase');
  return getSupabase().auth;
}

/** Wrong credentials and an unconfirmed e-mail are deliberately the same result. */
export async function signIn(email: string, password: string): Promise<SignInResult> {
  try {
    const { error } = await getAuth().signInWithPassword({ email, password });
    if (!error) return { ok: true };
    logDevError(error);
    if (error.code === 'invalid_credentials' || error.code === 'email_not_confirmed') {
      return { ok: false, kind: 'credentials' };
    }
    return { ok: false, kind: 'network' };
  } catch (e) {
    logDevError(e);
    return { ok: false, kind: 'network' };
  }
}

/** Ends the session. If the server cannot be reached, the saved session is removed from the device anyway. */
export async function signOut(): Promise<void> {
  try {
    const { error } = await getAuth().signOut();
    if (!error) return;
    logDevError(error);
  } catch (e) {
    logDevError(e);
  }
  try {
    await getAuth().signOut({ scope: 'local' });
  } catch (e) {
    logDevError(e);
  }
}

/** The session saved on the device, or null (also when it cannot be read). */
export async function getInitialSession(): Promise<Session | null> {
  try {
    const { data } = await getAuth().getSession();
    return data.session ?? null;
  } catch (e) {
    logDevError(e);
    return null;
  }
}

/** Calls back whenever the session changes. Returns a function that stops listening. */
export function subscribeToSession(callback: (session: Session | null) => void): () => void {
  try {
    const { data } = getAuth().onAuthStateChange((_event, session) => callback(session));
    return () => data.subscription.unsubscribe();
  } catch (e) {
    logDevError(e);
    return () => undefined;
  }
}
