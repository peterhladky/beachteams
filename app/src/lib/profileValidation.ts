import { texts } from '../i18n/texts';
import type { Language } from '../i18n/types';
import { passwordProblem, validateUsername } from './registrationValidation';

export type ProfileEditInput = { name: string; password: string; repeat: string };
export type ProfileEditErrors = { name?: string; password?: string };

/** Checks the name, and the password only when one of the two password fields is filled. */
export function validateProfileEdit(input: ProfileEditInput, language: Language = 'en'): ProfileEditErrors {
  const errors: ProfileEditErrors = {};
  const v = texts[language].validation;

  const nameMessage = validateUsername(input.name, language);
  if (nameMessage) errors.name = nameMessage;

  if (input.password !== '' || input.repeat !== '') {
    if (input.password === '') errors.password = v.passwordEmpty;
    else {
      const problem = passwordProblem(input.password, language);
      if (problem) errors.password = problem;
      else if (input.repeat === '') errors.password = v.repeatEmpty;
      else if (input.password !== input.repeat) errors.password = v.passwordsDiffer;
    }
  }

  return errors;
}
