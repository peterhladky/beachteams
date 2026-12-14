/**
 * Fake of `src/services/profile.ts` (REQ-106). No network. Deterministic.
 * Use it lazily, so jest.mock hoisting works:
 *
 *   const mockProfile = createProfileMock();
 *   jest.mock('../../../src/services/profile', () => ({
 *     getMyProfile: (...args: unknown[]) => mockProfile.getMyProfile(...(args as [string])),
 *     updateMyUsername: (...args: unknown[]) => mockProfile.updateMyUsername(...(args as [string])),
 *     updateMyLanguage: (...args: unknown[]) => mockProfile.updateMyLanguage(...(args as ['en' | 'sk'])),
 *     changeMyPassword: (...args: unknown[]) => mockProfile.changeMyPassword(...(args as [string])),
 *   }));
 */
export type ProfileLanguage = 'en' | 'sk';
export type MockProfile = { username: string; language: ProfileLanguage };

export type LoadResult = { ok: true; profile: MockProfile } | { ok: false; kind: string };
export type SaveResult = { ok: true } | { ok: false; kind: string };

export const OWN_PROFILE: MockProfile = { username: 'Anna_B', language: 'en' };

export function createProfileMock() {
  return {
    getMyProfile: jest.fn(
      async (_userId: string): Promise<LoadResult> => ({ ok: true, profile: { ...OWN_PROFILE } }),
    ),
    updateMyUsername: jest.fn(async (_name: string): Promise<SaveResult> => ({ ok: true })),
    updateMyLanguage: jest.fn(async (_language: ProfileLanguage): Promise<SaveResult> => ({ ok: true })),
    changeMyPassword: jest.fn(async (_password: string): Promise<SaveResult> => ({ ok: true })),
  };
}

export type ProfileMock = ReturnType<typeof createProfileMock>;

/** A promise that the test settles by hand (to keep a call "in flight"). */
export function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}
