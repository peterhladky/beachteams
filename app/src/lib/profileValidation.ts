import { passwordProblem, validateUsername } from './registrationValidation';

export type ProfileEditInput = { name: string; password: string; repeat: string };
export type ProfileEditErrors = { name?: string; password?: string };

/** Checks the name, and the password only when one of the two password fields is filled. */
export function validateProfileEdit(input: ProfileEditInput): ProfileEditErrors {
  const errors: ProfileEditErrors = {};

  const nameMessage = validateUsername(input.name);
  if (nameMessage) errors.name = nameMessage;

  if (input.password !== '' || input.repeat !== '') {
    if (input.password === '') errors.password = 'Please enter a password.';
    else {
      const problem = passwordProblem(input.password);
      if (problem) errors.password = problem;
      else if (input.repeat === '') errors.password = 'Please repeat the password.';
      else if (input.password !== input.repeat) errors.password = 'The passwords do not match.';
    }
  }

  return errors;
}
