/**
 * Fake of `getMyLanguage` from `src/services/profile.ts` (REQ-45). No network. Deterministic.
 * Use it together with `createProfileMock()` (REQ-106), lazily so jest.mock hoisting works:
 *
 *   const mockLanguage = createLanguageMock();
 *   jest.mock('../../../src/services/profile', () => ({
 *     ...,
 *     getMyLanguage: (userId: string) => mockLanguage.getMyLanguage(userId),
 *   }));
 */
export type LanguageResult = { ok: true; language: string } | { ok: false };

export function createLanguageMock() {
  return {
    getMyLanguage: jest.fn(async (_userId: string): Promise<LanguageResult> => ({ ok: true, language: 'en' })),
  };
}

export type LanguageMock = ReturnType<typeof createLanguageMock>;
