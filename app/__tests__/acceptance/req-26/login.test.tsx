import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { authError, createAuthMock, FAKE_SESSION } from '../../helpers/authMock';

const APP_DIR = './src/app';
const MSG_CREDENTIALS = 'The combination of e-mail and password is not correct.';
const MSG_NETWORK = 'Could not log in. Check your connection and try again.';

const mockAuth = createAuthMock();
jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => ({ auth: mockAuth }),
}));

beforeEach(() => {
  mockAuth.__setSession(null);
  mockAuth.getSession.mockClear();
  mockAuth.signInWithPassword.mockClear();
  mockAuth.signOut.mockClear();
});

async function openLogin() {
  await renderRouter(APP_DIR);
  await screen.findByRole('button', { name: 'Log in', hidden: true });
}

async function fillAndSubmit(email = 'member@example.com', password = 'secret-pass-1') {
  await fireEvent.changeText(screen.getByLabelText('E-mail', { hidden: true }), email);
  await fireEvent.changeText(screen.getByLabelText('Password', { hidden: true }), password);
  await fireEvent.press(screen.getByRole('button', { name: 'Log in', hidden: true }));
}

describe('REQ-26: Log in with e-mail and password and log out (log-in side)', () => {
  it('AC-1: with no saved session the first screen is the log-in screen with e-mail, password and log-in button', async () => {
    await openLogin();
    expect(screen.getByLabelText('E-mail', { hidden: true })).toBeTruthy();
    expect(screen.getByLabelText('Password', { hidden: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Log in', hidden: true })).toBeTruthy();
  });

  it('AC-1: there is no username field and no tab bar on the log-in screen', async () => {
    await openLogin();
    expect(screen.queryByLabelText(/user ?name/i, { hidden: true })).toBeNull();
    expect(screen.queryByPlaceholderText(/user ?name/i, { hidden: true })).toBeNull();
    expect(screen.queryAllByRole('tab', { hidden: true })).toHaveLength(0);
  });

  it('AC-2: the password field hides its characters when the screen first appears', async () => {
    await openLogin();
    expect(screen.getByLabelText('Password', { hidden: true }).props.secureTextEntry).toBe(true);
  });

  it('AC-2: the show-password control makes the characters readable and using it again hides them again', async () => {
    await openLogin();
    await fireEvent.press(screen.getByRole('button', { name: 'Show password', hidden: true }));
    expect(screen.getByLabelText('Password', { hidden: true }).props.secureTextEntry).toBeFalsy();
    await fireEvent.press(screen.getByRole('button', { name: 'Hide password', hidden: true }));
    expect(screen.getByLabelText('Password', { hidden: true }).props.secureTextEntry).toBe(true);
    expect(screen.getByRole('button', { name: 'Show password', hidden: true })).toBeTruthy();
  });

  it('AC-3: a successful sign-in calls Supabase once with the e-mail and password and shows the home tab', async () => {
    await openLogin();
    await fillAndSubmit('member@example.com', 'secret-pass-1');
    const home = await screen.findByRole('tab', { name: 'Play calendar', hidden: true });
    expect(home.props.accessibilityState?.selected).toBe(true);
    expect(mockAuth.signInWithPassword).toHaveBeenCalledTimes(1);
    expect(mockAuth.signInWithPassword).toHaveBeenCalledWith({
      email: 'member@example.com',
      password: 'secret-pass-1',
    });
    expect(screen.queryByRole('button', { name: 'Log in', hidden: true })).toBeNull();
  });

  it('AC-4: wrong credentials show the one message "The combination of e-mail and password is not correct."', async () => {
    mockAuth.signInWithPassword.mockResolvedValueOnce(authError('invalid_credentials'));
    await openLogin();
    await fillAndSubmit();
    expect(await screen.findByText(MSG_CREDENTIALS, { hidden: true })).toBeTruthy();
    expect(screen.queryByText(MSG_NETWORK, { hidden: true })).toBeNull();
    expect(screen.queryByRole('tab', { hidden: true })).toBeNull();
  });

  it('AC-4: an unconfirmed e-mail shows exactly the same message, nothing about confirmation', async () => {
    mockAuth.signInWithPassword.mockResolvedValueOnce(authError('email_not_confirmed'));
    await openLogin();
    await fillAndSubmit();
    expect(await screen.findByText(MSG_CREDENTIALS, { hidden: true })).toBeTruthy();
    expect(screen.queryByText(/confirm/i, { hidden: true })).toBeNull();
    expect(screen.queryByText(MSG_NETWORK, { hidden: true })).toBeNull();
  });

  it('AC-5: a network failure shows "Could not log in. Check your connection and try again." and keeps both field values', async () => {
    mockAuth.signInWithPassword.mockRejectedValueOnce(new Error('Network request failed'));
    await openLogin();
    await fillAndSubmit('member@example.com', 'secret-pass-1');
    expect(await screen.findByText(MSG_NETWORK, { hidden: true })).toBeTruthy();
    expect(screen.queryByText(MSG_CREDENTIALS, { hidden: true })).toBeNull();
    expect(screen.getByLabelText('E-mail', { hidden: true }).props.value).toBe('member@example.com');
    expect(screen.getByLabelText('Password', { hidden: true }).props.value).toBe('secret-pass-1');
  });

  it('AC-5: a server error (status 500) shows the same connection message and keeps both field values', async () => {
    mockAuth.signInWithPassword.mockResolvedValueOnce(authError('unexpected_failure', 500));
    await openLogin();
    await fillAndSubmit('member@example.com', 'secret-pass-1');
    expect(await screen.findByText(MSG_NETWORK, { hidden: true })).toBeTruthy();
    expect(screen.queryByText(MSG_CREDENTIALS, { hidden: true })).toBeNull();
    expect(screen.getByLabelText('E-mail', { hidden: true }).props.value).toBe('member@example.com');
    expect(screen.getByLabelText('Password', { hidden: true }).props.value).toBe('secret-pass-1');
  });

  it('AC-6: a link to the registration screen is shown and opens the registration screen', async () => {
    await openLogin();
    await fireEvent.press(screen.getByRole('link', { name: 'Register', hidden: true }));
    expect(await screen.findByLabelText('Username', { hidden: true })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Log in', hidden: true })).toBeNull();
  });

  it('AC-7: with no session, opening a tab path shows the log-in screen instead', async () => {
    for (const path of ['/my-teams', '/my-profile', '/my-replacements']) {
      await renderRouter(APP_DIR, { initialUrl: path });
      expect(await screen.findByRole('button', { name: 'Log in', hidden: true })).toBeTruthy();
      expect(screen.queryAllByRole('tab', { hidden: true })).toHaveLength(0);
    }
  });

  it('AC-7: with no session the registration screen can still be opened directly', async () => {
    await renderRouter(APP_DIR, { initialUrl: '/register' });
    expect(await screen.findByLabelText('Username', { hidden: true })).toBeTruthy();
    // The guard must have looked at the saved session before deciding.
    expect(mockAuth.getSession).toHaveBeenCalled();
  });

  it('AC-7: with a saved session the app starts on the home tab without asking for log-in', async () => {
    mockAuth.__setSession(FAKE_SESSION);
    await renderRouter(APP_DIR);
    const home = await screen.findByRole('tab', { name: 'Play calendar', hidden: true });
    expect(home.props.accessibilityState?.selected).toBe(true);
    expect(screen.queryByRole('button', { name: 'Log in', hidden: true })).toBeNull();
    expect(mockAuth.signInWithPassword).not.toHaveBeenCalled();
    // The saved session was read from Supabase to decide this.
    expect(mockAuth.getSession).toHaveBeenCalled();
  });
});
