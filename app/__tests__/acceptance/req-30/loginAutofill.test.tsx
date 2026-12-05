import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { createAuthMock } from '../../helpers/authMock';

const APP_DIR = './src/app';

const mockAuth = createAuthMock();
jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => ({ auth: mockAuth }),
}));

let setItemSpy: jest.SpyInstance;

beforeEach(() => {
  mockAuth.__setSession(null);
  mockAuth.getSession.mockClear();
  mockAuth.signInWithPassword.mockClear();
  mockAuth.signOut.mockClear();
  setItemSpy = jest.spyOn(AsyncStorage, 'setItem');
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function openLogin() {
  await renderRouter(APP_DIR);
  await screen.findByRole('button', { name: 'Log in', hidden: true });
}

describe("REQ-30: Let the phone's password manager fill e-mail and password (log-in)", () => {
  it('AC-4: the log-in e-mail field declares an e-mail/username hint and the password field a current-password hint', async () => {
    await openLogin();
    const email = screen.getByLabelText('E-mail', { hidden: true });
    const password = screen.getByLabelText('Password', { hidden: true });
    expect(email.props.autoComplete).toBe('email');
    expect(email.props.textContentType).toBe('username');
    expect(password.props.autoComplete).toBe('current-password');
    expect(password.props.textContentType).toBe('password');
    expect(password.props.secureTextEntry).toBe(true);
  });

  it('AC-5: after the password manager fills e-mail and password the fields show the values and no log-in request is made until "Log in" is tapped', async () => {
    await openLogin();
    await fireEvent.changeText(screen.getByLabelText('E-mail', { hidden: true }), 'member@example.com');
    await fireEvent.changeText(screen.getByLabelText('Password', { hidden: true }), 'secret-pass-1');

    expect(screen.getByLabelText('E-mail', { hidden: true }).props.value).toBe('member@example.com');
    expect(screen.getByLabelText('Password', { hidden: true }).props.value).toBe('secret-pass-1');
    expect(mockAuth.signInWithPassword).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Log in', hidden: true }));
    expect(await screen.findByRole('tab', { name: 'Play calendar', hidden: true })).toBeTruthy();
    expect(mockAuth.signInWithPassword).toHaveBeenCalledTimes(1);
    expect(mockAuth.signInWithPassword).toHaveBeenCalledWith({
      email: 'member@example.com',
      password: 'secret-pass-1',
    });
  });

  it('AC-7: after log-out the log-in screen has empty e-mail and password fields and the app wrote nothing to the phone storage', async () => {
    await openLogin();
    await fireEvent.changeText(screen.getByLabelText('E-mail', { hidden: true }), 'member@example.com');
    await fireEvent.changeText(screen.getByLabelText('Password', { hidden: true }), 'secret-pass-1');
    await fireEvent.press(screen.getByRole('button', { name: 'Log in', hidden: true }));
    await screen.findByRole('tab', { name: 'Play calendar', hidden: true });

    await act(async () => {
      await mockAuth.signOut();
    });
    await screen.findByRole('button', { name: 'Log in', hidden: true });

    expect(screen.getByLabelText('E-mail', { hidden: true }).props.value ?? '').toBe('');
    expect(screen.getByLabelText('Password', { hidden: true }).props.value ?? '').toBe('');
    // Supabase is mocked, so any write here would come from the app itself.
    expect(setItemSpy).not.toHaveBeenCalled();
  });
});
