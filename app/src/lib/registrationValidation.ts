import { texts } from '../i18n/texts';
import type { Language } from '../i18n/types';

export type RegistrationInput = {
  username: string;
  email: string;
  phone: string;
  password: string;
  repeatPassword: string;
  consent: boolean;
};

export type RegistrationField = 'username' | 'email' | 'phone' | 'password' | 'repeatPassword' | 'consent';

export type RegistrationErrors = Partial<Record<RegistrationField, string>>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+?[0-9]{7,15}$/;

export function normalizePhone(phone: string): string {
  return phone.trim().replace(/[\s-]/g, '');
}

/** The text for a name that is empty, too short or too long (after trimming), or undefined. */
export function validateUsername(name: string, language: Language = 'en'): string | undefined {
  const v = texts[language].validation;
  const username = name.trim();
  if (username.length === 0) return v.usernameEmpty;
  if (username.length < 3 || username.length > 20) return v.usernameLength;
  return undefined;
}

export function passwordProblem(password: string, language: Language = 'en'): string | undefined {
  const v = texts[language].validation;
  if (password.length === 0) return v.passwordEmpty;
  if (password.length < 8) return v.passwordShort;
  if (!/[A-Z]/.test(password)) return v.passwordCapital;
  if (!/[a-z]/.test(password)) return v.passwordSmall;
  if (!/[0-9]/.test(password)) return v.passwordNumber;
  if (!/[^A-Za-z0-9]/.test(password)) return v.passwordSpecial;
  return undefined;
}

export function validateRegistration(input: RegistrationInput): RegistrationErrors {
  const errors: RegistrationErrors = {};

  const username = input.username.trim();
  if (username.length === 0) errors.username = 'Please enter a username.';
  else if (username.length < 3 || username.length > 20) {
    errors.username = 'The username needs 3 to 20 characters.';
  }

  const email = input.email.trim();
  if (email.length === 0) errors.email = 'Please enter your e-mail.';
  else if (!EMAIL_PATTERN.test(email)) errors.email = 'Please enter a valid e-mail address.';

  const phone = normalizePhone(input.phone);
  if (phone.length === 0) errors.phone = 'Please enter your phone number.';
  else if (!PHONE_PATTERN.test(phone)) {
    errors.phone = 'Use 7 to 15 digits, with an optional + at the start.';
  }

  const passwordMessage = passwordProblem(input.password);
  if (passwordMessage) errors.password = passwordMessage;

  if (input.repeatPassword.length === 0) errors.repeatPassword = 'Please repeat the password.';
  else if (input.password !== input.repeatPassword) {
    errors.repeatPassword = 'The passwords do not match.';
  }

  if (!input.consent) errors.consent = 'Please accept the data-protection text.';

  return errors;
}
