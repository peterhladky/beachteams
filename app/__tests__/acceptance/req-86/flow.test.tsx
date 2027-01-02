/**
 * REQ-86 app side: registration starts when the main screens are reached; log-out removes this phone's
 * token first but is never blocked by it. The push service is mocked at its module boundary.
 */
import { Alert, type AlertButton } from 'react-native';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { createAuthMock, FAKE_SESSION } from '../../helpers/authMock';

const APP_DIR = './src/app';

const mockAuth = createAuthMock();
jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => ({ auth: mockAuth }),
}));

const mockRegister = jest.fn();
const mockRemove = jest.fn();
jest.mock('../../../src/services/pushTokens', () => ({
  registerThisPhone: (...a: unknown[]) => mockRegister(...a),
  removeThisPhone: (...a: unknown[]) => mockRemove(...a),
}));

const events: string[] = [];
// The default fake ends the session AND tells the auth listeners, which is how the app learns about a log-out.
const defaultSignOut = mockAuth.signOut.getMockImplementation()!;

beforeEach(() => {
  events.length = 0;
  mockRegister.mockReset();
  mockRemove.mockReset();
  mockRegister.mockResolvedValue(undefined);
  mockRemove.mockImplementation(async () => {
    events.push('remove');
  });
  mockAuth.__setSession(FAKE_SESSION);
  mockAuth.signOut.mockClear();
  mockAuth.signOut.mockImplementation(async () => {
    events.push('signOut');
    return defaultSignOut();
  });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function openProfileAndGetConfirm() {
  const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await renderRouter(APP_DIR, { initialUrl: '/my-profile' });
  const button = await screen.findByRole('button', { name: 'Log out', hidden: true });
  await fireEvent.press(button);
  const buttons = (alertSpy.mock.calls[0][2] ?? []) as AlertButton[];
  const confirm = buttons.find((b) => b.text === 'Log out');
  if (!confirm?.onPress) throw new Error('no Log out button in the alert');
  return confirm.onPress;
}

describe('REQ-86: Register a phone for push notifications (app side)', () => {
  it('AC-1: a logged-in member reaching the main screens triggers the registration once', async () => {
    await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(await screen.findByRole('tab', { name: 'My profile', hidden: true })).toBeTruthy();
    expect(mockRegister).toHaveBeenCalledTimes(1);
    // Moving between tabs does not start it again.
    await fireEvent.press(screen.getByRole('tab', { name: 'My profile', hidden: true }));
    expect(mockRegister).toHaveBeenCalledTimes(1);
  });

  it('AC-1: nothing is registered while nobody is logged in (log-in screen)', async () => {
    mockAuth.__setSession(null);
    await renderRouter(APP_DIR, { initialUrl: '/login' });
    expect(await screen.findByRole('button', { name: 'Log in', hidden: true })).toBeTruthy();
    expect(mockRegister).not.toHaveBeenCalled();
  });

  it('AC-1: logging in (after the app opened logged out) triggers the registration for the new session', async () => {
    mockAuth.__setSession(null);
    await renderRouter(APP_DIR, { initialUrl: '/login' });
    await screen.findByRole('button', { name: 'Log in', hidden: true });
    expect(mockRegister).not.toHaveBeenCalled();
    await act(async () => {
      await mockAuth.signInWithPassword({ email: 'member@example.com', password: 'secret-pass-1' });
    });
    expect(await screen.findByRole('tab', { name: 'My profile', hidden: true })).toBeTruthy();
    expect(mockRegister).toHaveBeenCalledTimes(1);
  });

  it('AC-4: a registration that fails does not show any error and the member can use the app', async () => {
    mockRegister.mockRejectedValue(new Error('denied'));
    await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(await screen.findByRole('tab', { name: 'My profile', hidden: true })).toBeTruthy();
    expect(screen.queryByText(/notification/i)).toBeNull();
    expect(screen.queryByText(/error/i)).toBeNull();
  });

  it('AC-6: confirming "Log out" removes this phone\'s token first, then logs out and shows the log-in screen', async () => {
    const confirm = await openProfileAndGetConfirm();
    await act(async () => {
      confirm();
    });
    expect(await screen.findByRole('button', { name: 'Log in', hidden: true })).toBeTruthy();
    expect(mockRemove).toHaveBeenCalledTimes(1);
    expect(mockAuth.signOut).toHaveBeenCalledTimes(1);
    expect(events).toEqual(['remove', 'signOut']);
  });

  it('AC-7: when removing the token fails, the member is still logged out and sees the log-in screen', async () => {
    mockRemove.mockImplementation(async () => {
      events.push('remove');
      throw new Error('no network');
    });
    const confirm = await openProfileAndGetConfirm();
    await act(async () => {
      confirm();
    });
    expect(await screen.findByRole('button', { name: 'Log in', hidden: true })).toBeTruthy();
    expect(mockAuth.signOut).toHaveBeenCalledTimes(1);
  });

  it('AC-7: when removing the token never finishes, log-out still happens after a short wait', async () => {
    mockRemove.mockImplementation(() => {
      events.push('remove');
      return new Promise<void>(() => undefined);
    });
    const confirm = await openProfileAndGetConfirm();
    await act(async () => {
      confirm();
    });
    // Real timers on purpose: fake timers switched on after the render make the clean-up loop forever.
    expect(await screen.findByRole('button', { name: 'Log in', hidden: true }, { timeout: 15000 })).toBeTruthy();
    expect(mockAuth.signOut).toHaveBeenCalledTimes(1);
    expect(events).toEqual(['remove', 'signOut']);
  }, 20000);
});
