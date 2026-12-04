import { getSupabase } from '../../src/lib/supabase';

describe('getSupabase', () => {
  const original = { ...process.env };
  afterEach(() => {
    // Restore in place: Expo's env transform keeps a reference to the process.env object.
    Object.assign(process.env, original);
  });

  it('fails with a clear message when env is missing', () => {
    delete process.env.EXPO_PUBLIC_SUPABASE_URL;
    delete process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    expect(() => getSupabase()).toThrow(/not configured/i);
  });

  it('is configured by the URL and the publishable key', () => {
    process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
    expect(() => getSupabase()).not.toThrow();
  });
});
