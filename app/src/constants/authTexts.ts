/**
 * Texts of the log-in screen (always English). The log-out and loading texts of the logged-in
 * app live in `src/i18n/texts.ts`.
 */
export const authTexts = {
  loginTitle: 'Log in',
  emailLabel: 'E-mail',
  passwordLabel: 'Password',
  showPassword: 'Show password',
  hidePassword: 'Hide password',
  showShort: 'Show',
  hideShort: 'Hide',
  loginButton: 'Log in',
  loggingIn: 'Logging in...',
  registerLink: 'Register',
  registerHint: 'No account yet?',
  credentialsError: 'The combination of e-mail and password is not correct.',
  networkError: 'Could not log in. Check your connection and try again.',
  loadingSession: 'Loading...',
} as const;
