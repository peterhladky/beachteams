import type { ProfileLanguage } from '../services/profile';

/** The two languages of the app. Same codes as the language saved on the account. */
export type Language = ProfileLanguage;

export const DEFAULT_LANGUAGE: Language = 'en';

/** Turns any value read from the account into a known language; anything else is English. */
export function toLanguage(value: unknown): Language {
  return value === 'sk' ? 'sk' : DEFAULT_LANGUAGE;
}
