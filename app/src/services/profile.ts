export type ProfileLanguage = 'en' | 'sk';
export type MyProfile = { username: string; language: ProfileLanguage };

export type LoadProfileResult = { ok: true; profile: MyProfile } | { ok: false; kind: 'network' };
export type SaveResult = { ok: true } | { ok: false; kind: 'username_taken' | 'network' };

/** Development only: logs the error code and message. Never the password. */
function logDevError(err: unknown): void {
  if (!__DEV__) return;
  const { code, message } = (err ?? {}) as { code?: unknown; message?: unknown };
  console.warn('[profile] failed', { code: code ?? null, message: message ?? String(err) });
}

function client() {
  // Loaded on first use, like auth.ts: the Supabase client must not be able to stop the app from opening.
  const { getSupabase } = require('../lib/supabase') as typeof import('../lib/supabase');
  return getSupabase();
}

export async function getMyProfile(userId: string): Promise<LoadProfileResult> {
  try {
    const supabase = client();
    const [profiles, privateRow] = await Promise.all([
      supabase.from('profiles').select('username').eq('id', userId).single(),
      supabase.from('profile_private').select('language').eq('id', userId).single(),
    ]);
    if (profiles.error || privateRow.error || !profiles.data || !privateRow.data) {
      logDevError(profiles.error ?? privateRow.error);
      return { ok: false, kind: 'network' };
    }
    const language: ProfileLanguage = privateRow.data.language === 'sk' ? 'sk' : 'en';
    return { ok: true, profile: { username: String(profiles.data.username), language } };
  } catch (e) {
    logDevError(e);
    return { ok: false, kind: 'network' };
  }
}

/** Reads only the language of the given member (own row). Never throws. */
export async function getMyLanguage(
  userId: string,
): Promise<{ ok: true; language: ProfileLanguage } | { ok: false }> {
  try {
    const { data, error } = await client().from('profile_private').select('language').eq('id', userId).single();
    if (error || !data) {
      logDevError(error);
      return { ok: false };
    }
    return { ok: true, language: data.language === 'sk' ? 'sk' : 'en' };
  } catch (e) {
    logDevError(e);
    return { ok: false };
  }
}

export async function updateMyUsername(name: string): Promise<SaveResult> {
  try {
    const { error } = await client().rpc('update_my_username', { p_name: name });
    if (!error) return { ok: true };
    logDevError(error);
    return error.code === '23505' ? { ok: false, kind: 'username_taken' } : { ok: false, kind: 'network' };
  } catch (e) {
    logDevError(e);
    return { ok: false, kind: 'network' };
  }
}

export async function updateMyLanguage(language: ProfileLanguage): Promise<SaveResult> {
  try {
    const { error } = await client().rpc('update_my_language', { p_language: language });
    if (!error) return { ok: true };
    logDevError(error);
    return { ok: false, kind: 'network' };
  } catch (e) {
    logDevError(e);
    return { ok: false, kind: 'network' };
  }
}

/** The password goes only to Supabase Auth. It is never logged or returned. */
export async function changeMyPassword(password: string): Promise<SaveResult> {
  try {
    const { error } = await client().auth.updateUser({ password });
    if (!error) return { ok: true };
    logDevError(error);
    return { ok: false, kind: 'network' };
  } catch (e) {
    logDevError(e);
    return { ok: false, kind: 'network' };
  }
}
