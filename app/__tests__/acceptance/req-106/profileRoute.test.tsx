import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { createAuthMock, FAKE_SESSION } from '../../helpers/authMock';
import { createProfileMock, OWN_PROFILE } from '../../helpers/profileMock';

const APP_DIR = './src/app';

const mockAuth = createAuthMock();
jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => ({ auth: mockAuth }),
}));

const mockProfile = createProfileMock();
jest.mock('../../../src/services/profile', () => ({
  getMyProfile: (userId: string) => mockProfile.getMyProfile(userId),
  updateMyUsername: (name: string) => mockProfile.updateMyUsername(name),
  updateMyLanguage: (language: 'en' | 'sk') => mockProfile.updateMyLanguage(language),
  changeMyPassword: (password: string) => mockProfile.changeMyPassword(password),
}));

const H = { hidden: true } as const;

beforeEach(() => {
  mockAuth.__setSession(FAKE_SESSION);
  mockAuth.signOut.mockClear();
  mockProfile.getMyProfile.mockReset();
  mockProfile.changeMyPassword.mockReset();
  mockProfile.getMyProfile.mockResolvedValue({ ok: true, profile: { ...OWN_PROFILE } });
  mockProfile.changeMyPassword.mockResolvedValue({ ok: true });
});

describe('REQ-106: Edit display name, language and password on My profile (route)', () => {
  it('AC-1: the My profile tab shows the form for the logged-in member together with the Log out button', async () => {
    await renderRouter(APP_DIR, { initialUrl: '/my-profile' });

    expect(await screen.findByLabelText('Display name', H)).toHaveDisplayValue(OWN_PROFILE.username);
    expect(mockProfile.getMyProfile).toHaveBeenCalledWith(FAKE_SESSION.user.id);
    expect(screen.getByRole('radio', { name: 'English', ...H })).toBeSelected();
    expect(screen.getByRole('radio', { name: 'Slovenčina', ...H })).not.toBeSelected();
    expect(screen.getByLabelText('New password', H)).toHaveDisplayValue('');
    expect(screen.getByLabelText('Repeat new password', H)).toHaveDisplayValue('');
    expect(screen.getByRole('button', { name: 'Save', ...H })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Log out', ...H })).toBeTruthy();
    // The title of REQ-6 stays.
    expect(screen.getByRole('header', { name: 'My profile', ...H })).toBeTruthy();
  });

  it('AC-9: when the profile cannot be loaded, "Try again" and Log out are shown and the form is not', async () => {
    mockProfile.getMyProfile.mockResolvedValue({ ok: false, kind: 'network' });
    await renderRouter(APP_DIR, { initialUrl: '/my-profile' });

    expect(await screen.findByRole('button', { name: 'Try again', ...H })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Log out', ...H })).toBeTruthy();
    expect(screen.queryByLabelText('Display name', H)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save', ...H })).toBeNull();
  });

  it('AC-9: while the profile loads, the Log out button is already available', async () => {
    mockProfile.getMyProfile.mockReturnValue(new Promise(() => undefined));
    await renderRouter(APP_DIR, { initialUrl: '/my-profile' });

    expect(await screen.findByTestId('profile-loading', H)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Log out', ...H })).toBeTruthy();
  });

  it('AC-6: after a password change the member stays logged in', async () => {
    await renderRouter(APP_DIR, { initialUrl: '/my-profile' });
    await fireEvent.changeText(await screen.findByLabelText('New password', H), 'Sandy#Beach1');
    await fireEvent.changeText(screen.getByLabelText('Repeat new password', H), 'Sandy#Beach1');
    await fireEvent.press(screen.getByRole('button', { name: 'Save', ...H }));

    await waitFor(() => expect(mockProfile.changeMyPassword).toHaveBeenCalledWith('Sandy#Beach1'));
    await waitFor(() => expect(screen.getByLabelText('New password', H)).toHaveDisplayValue(''));
    expect(mockAuth.signOut).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Log in', ...H })).toBeNull();
    expect(screen.getByRole('tab', { name: 'My profile', ...H })).toBeTruthy();
  });
});
