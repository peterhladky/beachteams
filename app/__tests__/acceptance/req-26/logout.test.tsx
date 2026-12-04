import { Alert, type AlertButton } from 'react-native';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { createAuthMock, FAKE_SESSION } from '../../helpers/authMock';

const APP_DIR = './src/app';

const mockAuth = createAuthMock();
jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => ({ auth: mockAuth }),
}));

beforeEach(() => {
  mockAuth.__setSession(FAKE_SESSION);
  mockAuth.signOut.mockClear();
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function openProfileAndAskToLogOut() {
  const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await renderRouter(APP_DIR, { initialUrl: '/my-profile' });
  const button = await screen.findByRole('button', { name: 'Log out', hidden: true });
  await fireEvent.press(button);
  expect(alertSpy).toHaveBeenCalledTimes(1);
  const [title, , buttons] = alertSpy.mock.calls[0];
  return { title, buttons: (buttons ?? []) as AlertButton[] };
}

describe('REQ-26: Log in with e-mail and password and log out (log-out side)', () => {
  it('AC-8: the My profile tab has a "Log out" button; using it asks "Log out?" with Cancel and Log out', async () => {
    const { title, buttons } = await openProfileAndAskToLogOut();
    expect(title).toBe('Log out?');
    expect(buttons.map((b) => b.text)).toEqual(['Cancel', 'Log out']);
    expect(buttons[0].style).toBe('cancel');
    // Asking alone does not end the session.
    expect(mockAuth.signOut).not.toHaveBeenCalled();
  });

  it('AC-8: choosing Cancel keeps the member logged in', async () => {
    const { buttons } = await openProfileAndAskToLogOut();
    const cancel = buttons.find((b) => b.text === 'Cancel');
    await act(async () => {
      cancel?.onPress?.();
    });
    expect(mockAuth.signOut).not.toHaveBeenCalled();
    expect(screen.getByRole('tab', { name: 'My profile', hidden: true }).props.accessibilityState?.selected).toBe(true);
    expect(screen.queryByRole('button', { name: 'Log in', hidden: true })).toBeNull();
  });

  it('AC-8: choosing Log out ends the session and shows the log-in screen', async () => {
    const { buttons } = await openProfileAndAskToLogOut();
    const confirm = buttons.find((b) => b.text === 'Log out');
    await act(async () => {
      confirm?.onPress?.();
    });
    expect(mockAuth.signOut).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('button', { name: 'Log in', hidden: true })).toBeTruthy();
    expect(screen.queryAllByRole('tab', { hidden: true })).toHaveLength(0);
  });
});
