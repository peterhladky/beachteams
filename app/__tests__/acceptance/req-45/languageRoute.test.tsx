import { Alert } from 'react-native';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { createAuthMock, FAKE_SESSION } from '../../helpers/authMock';
import { createLanguageMock } from '../../helpers/languageMock';
import { createProfileMock, deferred, OWN_PROFILE, type SaveResult } from '../../helpers/profileMock';

// Real route tree of the app, rendered by Expo Router's test renderer. Supabase and the profile
// service are mocked at the module boundary: no network.
const APP_DIR = './src/app';

const mockAuth = createAuthMock();
jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => ({ auth: mockAuth }),
}));

const mockProfile = createProfileMock();
const mockLanguage = createLanguageMock();
jest.mock('../../../src/services/profile', () => ({
  getMyProfile: (userId: string) => mockProfile.getMyProfile(userId),
  updateMyUsername: (name: string) => mockProfile.updateMyUsername(name),
  updateMyLanguage: (language: 'en' | 'sk') => mockProfile.updateMyLanguage(language),
  changeMyPassword: (password: string) => mockProfile.changeMyPassword(password),
  getMyLanguage: (userId: string) => mockLanguage.getMyLanguage(userId),
}));

const H = { hidden: true } as const;
const GOOD_PASSWORD = 'Sandy#Beach1';

/** The member's saved language, as the account (and My profile) report it. */
function saveMemberLanguage(language: 'en' | 'sk') {
  mockLanguage.getMyLanguage.mockResolvedValue({ ok: true, language });
  mockProfile.getMyProfile.mockResolvedValue({ ok: true, profile: { ...OWN_PROFILE, language } });
}

const tab = (name: string) => screen.getByRole('tab', { name, ...H });
const queryTab = (name: string) => screen.queryByRole('tab', { name, ...H });
const button = (name: string) => screen.getByRole('button', { name, ...H });
const radio = (name: string) => screen.getByRole('radio', { name, ...H });
const message = () => screen.getByTestId('profile-message', H);

async function openProfile() {
  await renderRouter(APP_DIR, { initialUrl: '/my-profile' });
}

beforeEach(() => {
  mockAuth.__setSession(FAKE_SESSION);
  mockAuth.signOut.mockClear();
  mockAuth.signInWithPassword.mockClear();
  mockProfile.getMyProfile.mockReset();
  mockProfile.updateMyUsername.mockReset();
  mockProfile.updateMyLanguage.mockReset();
  mockProfile.changeMyPassword.mockReset();
  mockLanguage.getMyLanguage.mockReset();
  mockProfile.updateMyUsername.mockResolvedValue({ ok: true });
  mockProfile.updateMyLanguage.mockResolvedValue({ ok: true });
  mockProfile.changeMyPassword.mockResolvedValue({ ok: true });
  saveMemberLanguage('en');
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('REQ-45: Show tabs and My profile in English or Slovak per saved language', () => {
  describe('AC-1: a member with Slovak saved', () => {
    beforeEach(() => saveMemberLanguage('sk'));

    it('AC-1: the language is read from the member\'s own account and the four tab titles are Slovak', async () => {
      await openProfile();
      expect(await screen.findByRole('tab', { name: 'Môj profil', ...H })).toBeTruthy();
      expect(mockLanguage.getMyLanguage).toHaveBeenCalledWith(FAKE_SESSION.user.id);
      expect(tab('Moje tímy')).toBeTruthy();
      expect(tab('Kalendár hier')).toBeTruthy();
      expect(tab('Moje náhrady')).toBeTruthy();
      for (const english of ['My Teams', 'Play calendar', 'My replacements', 'My profile']) {
        expect(queryTab(english)).toBeNull();
      }
    });

    it('AC-1: the My profile title, fields, language choices and buttons are Slovak', async () => {
      await openProfile();
      expect(await screen.findByLabelText('Zobrazované meno', H)).toHaveDisplayValue(OWN_PROFILE.username);
      expect(screen.getByRole('header', { name: 'Môj profil', ...H })).toBeTruthy();
      expect(screen.getByText('Jazyk', H)).toBeTruthy();
      expect(screen.getByLabelText('Nové heslo', H)).toBeTruthy();
      expect(screen.getByLabelText('Zopakuj nové heslo', H)).toBeTruthy();
      expect(button('Uložiť')).toBeTruthy();
      expect(button('Odhlásiť sa')).toBeTruthy();
      expect(screen.queryByLabelText('Display name', H)).toBeNull();
      expect(screen.queryByRole('button', { name: 'Save', ...H })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Log out', ...H })).toBeNull();
    });

    it('AC-1: the log-out confirmation is Slovak', async () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      await openProfile();
      await fireEvent.press(await screen.findByRole('button', { name: 'Odhlásiť sa', ...H }));

      expect(alert).toHaveBeenCalledTimes(1);
      const [title, , buttons] = alert.mock.calls[0];
      expect(title).toBe('Odhlásiť sa?');
      expect((buttons ?? []).map((b) => b.text)).toEqual(['Zrušiť', 'Odhlásiť sa']);
    });

    it('AC-1: the loading indicator of My profile is labelled in Slovak', async () => {
      mockProfile.getMyProfile.mockReturnValue(new Promise(() => undefined));
      await openProfile();
      const spinner = await screen.findByTestId('profile-loading', H);
      expect(spinner.props.accessibilityLabel).toBe('Načítava sa...');
    });

    it('AC-1: the load error and "Try again" are Slovak', async () => {
      mockProfile.getMyProfile.mockResolvedValue({ ok: false, kind: 'network' });
      await openProfile();
      expect(await screen.findByTestId('profile-load-error', H)).toHaveTextContent(
        'Tvoj profil sa nepodarilo načítať. Skontroluj pripojenie a skús to znova.',
      );
      expect(button('Skúsiť znova')).toBeTruthy();
    });

    it('AC-1: the name error, "taken" message and confirmation are Slovak', async () => {
      await openProfile();
      const name = await screen.findByLabelText('Zobrazované meno', H);

      await fireEvent.changeText(name, 'ab');
      await fireEvent.press(button('Uložiť'));
      expect(await screen.findByTestId('profile-error-name', H)).toHaveTextContent(
        'Používateľské meno musí mať 3 až 20 znakov.',
      );

      mockProfile.updateMyUsername.mockResolvedValueOnce({ ok: false, kind: 'username_taken' });
      await fireEvent.changeText(name, 'Bob_B');
      await fireEvent.press(button('Uložiť'));
      expect(await screen.findByTestId('profile-error-name', H)).toHaveTextContent('Toto meno je už obsadené.');

      await fireEvent.changeText(name, 'Anna_Sun');
      await fireEvent.press(button('Uložiť'));
      await waitFor(() => expect(message()).toHaveTextContent('Zmeny sú uložené.'));
    });

    it('AC-1: the "saving" text on the Save button is Slovak while a save runs', async () => {
      const pending = deferred<SaveResult>();
      mockProfile.updateMyUsername.mockReturnValue(pending.promise);
      await openProfile();
      await fireEvent.changeText(await screen.findByLabelText('Zobrazované meno', H), 'Anna_Sun');
      await fireEvent.press(button('Uložiť'));
      expect(await screen.findByText('Ukladá sa...', H)).toBeTruthy();
      pending.resolve({ ok: true });
      await waitFor(() => expect(message()).toHaveTextContent('Zmeny sú uložené.'));
    });

    it('AC-1: the failure messages for name and password are Slovak', async () => {
      mockProfile.updateMyUsername.mockResolvedValueOnce({ ok: false, kind: 'network' });
      mockProfile.changeMyPassword.mockResolvedValueOnce({ ok: false, kind: 'network' });
      await openProfile();
      await fireEvent.changeText(await screen.findByLabelText('Zobrazované meno', H), 'Anna_Sun');
      await fireEvent.changeText(screen.getByLabelText('Nové heslo', H), GOOD_PASSWORD);
      await fireEvent.changeText(screen.getByLabelText('Zopakuj nové heslo', H), GOOD_PASSWORD);
      await fireEvent.press(button('Uložiť'));

      await waitFor(() =>
        expect(message()).toHaveTextContent('Meno sa nepodarilo uložiť. Skús to znova.', { exact: false }),
      );
      expect(message()).toHaveTextContent('Heslo sa nepodarilo zmeniť. Skús to znova.', { exact: false });
    });

    it.each([
      ['too short', 'Ab1!cde', 'Ab1!cde', 'Heslo musí mať aspoň 8 znakov.'],
      ['no capital letter', 'sandy#beach1', 'sandy#beach1', 'Heslo musí obsahovať veľké písmeno.'],
      ['no small letter', 'SANDY#BEACH1', 'SANDY#BEACH1', 'Heslo musí obsahovať malé písmeno.'],
      ['no number', 'Sandy#Beach', 'Sandy#Beach', 'Heslo musí obsahovať číslicu.'],
      ['no special character', 'SandyBeach1', 'SandyBeach1', 'Heslo musí obsahovať špeciálny znak.'],
      ['the repeat differs', GOOD_PASSWORD, 'Wave#Rider22', 'Heslá sa nezhodujú.'],
      ['only the new password is filled', GOOD_PASSWORD, '', 'Zopakuj heslo.'],
      ['only the repeat is filled', '', GOOD_PASSWORD, 'Zadaj heslo.'],
    ])('AC-1: the password message is Slovak when %s', async (_label, password, repeat, expected) => {
      await openProfile();
      await fireEvent.changeText(await screen.findByLabelText('Nové heslo', H), password);
      await fireEvent.changeText(screen.getByLabelText('Zopakuj nové heslo', H), repeat);
      await fireEvent.press(button('Uložiť'));
      expect(await screen.findByTestId('profile-error-password', H)).toHaveTextContent(expected);
      expect(mockProfile.changeMyPassword).not.toHaveBeenCalled();
    });

    it('AC-1: a language that cannot be saved is reported in Slovak', async () => {
      mockProfile.updateMyLanguage.mockResolvedValueOnce({ ok: false, kind: 'network' });
      await openProfile();
      await fireEvent.press(await screen.findByRole('radio', { name: 'English', ...H }));
      await fireEvent.press(button('Uložiť'));
      await waitFor(() => expect(message()).toHaveTextContent('Jazyk sa nepodarilo uložiť. Skús to znova.'));
    });

    it('AC-1: the language is read at login too: the log-in screen is English, then the tabs are Slovak', async () => {
      mockAuth.__setSession(null);
      await renderRouter(APP_DIR, { initialUrl: '/login' });
      await fireEvent.changeText(await screen.findByLabelText('E-mail', H), 'member@example.com');
      await fireEvent.changeText(screen.getByLabelText('Password', H), GOOD_PASSWORD);
      await fireEvent.press(screen.getByRole('button', { name: 'Log in', ...H }));

      expect(await screen.findByRole('tab', { name: 'Moje tímy', ...H })).toBeTruthy();
      expect(mockLanguage.getMyLanguage).toHaveBeenCalledWith(FAKE_SESSION.user.id);
      expect(tab('Kalendár hier')).toBeTruthy();
    });
  });

  describe('AC-2: a member with English saved', () => {
    it('AC-2: the tabs and My profile texts are the English texts as before', async () => {
      await openProfile();
      expect(await screen.findByLabelText('Display name', H)).toHaveDisplayValue(OWN_PROFILE.username);
      for (const name of ['My Teams', 'Play calendar', 'My replacements', 'My profile']) {
        expect(tab(name)).toBeTruthy();
      }
      expect(screen.getByRole('header', { name: 'My profile', ...H })).toBeTruthy();
      expect(screen.getByText('Language', H)).toBeTruthy();
      expect(screen.getByLabelText('New password', H)).toBeTruthy();
      expect(screen.getByLabelText('Repeat new password', H)).toBeTruthy();
      expect(button('Save')).toBeTruthy();
      expect(button('Log out')).toBeTruthy();
      expect(queryTab('Môj profil')).toBeNull();
    });

    it('AC-2: the log-out confirmation is English', async () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      await openProfile();
      await fireEvent.press(await screen.findByRole('button', { name: 'Log out', ...H }));

      const [title, , buttons] = alert.mock.calls[0];
      expect(title).toBe('Log out?');
      expect((buttons ?? []).map((b) => b.text)).toEqual(['Cancel', 'Log out']);
    });

    it('AC-2: the profile messages are English', async () => {
      await openProfile();
      const name = await screen.findByLabelText('Display name', H);
      await fireEvent.changeText(name, 'ab');
      await fireEvent.press(button('Save'));
      expect(await screen.findByTestId('profile-error-name', H)).toHaveTextContent(
        'The username needs 3 to 20 characters.',
      );
      await fireEvent.changeText(name, 'Anna_Sun');
      await fireEvent.press(button('Save'));
      await waitFor(() => expect(message()).toHaveTextContent('Your changes are saved.'));
    });
  });

  describe('AC-3: nobody is logged in', () => {
    beforeEach(() => {
      mockAuth.__setSession(null);
      saveMemberLanguage('sk');
    });

    it('AC-3: the log-in screen is English and no language is read', async () => {
      await renderRouter(APP_DIR, { initialUrl: '/login' });
      expect(await screen.findByRole('header', { name: 'Log in', ...H })).toBeTruthy();
      expect(screen.getByLabelText('E-mail', H)).toBeTruthy();
      expect(screen.getByLabelText('Password', H)).toBeTruthy();
      expect(screen.getByText('Register', H)).toBeTruthy();
      expect(screen.getByText('No account yet?', H)).toBeTruthy();
      expect(mockLanguage.getMyLanguage).not.toHaveBeenCalled();
    });

    it('AC-3: the registration screen is English', async () => {
      await renderRouter(APP_DIR, { initialUrl: '/register' });
      expect(await screen.findByLabelText('Username', H)).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Register', ...H })).toBeTruthy();
      expect(screen.queryByLabelText('Používateľské meno', H)).toBeNull();
      expect(mockLanguage.getMyLanguage).not.toHaveBeenCalled();
    });
  });

  describe('AC-4: changing the language on My profile', () => {
    it('AC-4: English to Slovak: after Save the screen and the tabs are Slovak without a restart', async () => {
      await openProfile();
      await fireEvent.press(await screen.findByRole('radio', { name: 'Slovenčina', ...H }));
      await fireEvent.press(button('Save'));

      await waitFor(() => expect(mockProfile.updateMyLanguage).toHaveBeenCalledWith('sk'));
      expect(await screen.findByRole('tab', { name: 'Môj profil', ...H })).toBeTruthy();
      expect(tab('Moje tímy')).toBeTruthy();
      expect(tab('Kalendár hier')).toBeTruthy();
      expect(tab('Moje náhrady')).toBeTruthy();
      expect(screen.getByLabelText('Zobrazované meno', H)).toBeTruthy();
      expect(button('Uložiť')).toBeTruthy();
      expect(button('Odhlásiť sa')).toBeTruthy();
      expect(queryTab('My profile')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Save', ...H })).toBeNull();
      // The same screen stayed: the form was not reloaded from the server.
      expect(mockProfile.getMyProfile).toHaveBeenCalledTimes(1);
    });

    it('AC-4: Slovak to English: after Save the screen and the tabs are English', async () => {
      saveMemberLanguage('sk');
      await openProfile();
      await fireEvent.press(await screen.findByRole('radio', { name: 'English', ...H }));
      await fireEvent.press(button('Uložiť'));

      await waitFor(() => expect(mockProfile.updateMyLanguage).toHaveBeenCalledWith('en'));
      expect(await screen.findByRole('tab', { name: 'My profile', ...H })).toBeTruthy();
      expect(tab('My Teams')).toBeTruthy();
      expect(button('Save')).toBeTruthy();
      expect(button('Log out')).toBeTruthy();
      expect(queryTab('Môj profil')).toBeNull();
    });

    it('AC-4: choosing a language without pressing Save does not change the language', async () => {
      await openProfile();
      await fireEvent.press(await screen.findByRole('radio', { name: 'Slovenčina', ...H }));
      expect(tab('My profile')).toBeTruthy();
      expect(queryTab('Môj profil')).toBeNull();
      expect(button('Save')).toBeTruthy();
    });
  });

  describe('AC-5: the language choices', () => {
    it.each([
      ['English', 'en', 'Language', 'Slovenčina'],
      ['Slovak', 'sk', 'Jazyk', 'English'],
    ] as const)('AC-5: with %s active both choices are "English" and "Slovenčina" and the active one is selected', async (_name, code, label, other) => {
      saveMemberLanguage(code);
      await openProfile();
      expect(await screen.findByText(label, H)).toBeTruthy();
      const active = code === 'en' ? 'English' : 'Slovenčina';
      expect(radio(active)).toBeSelected();
      expect(radio(other)).not.toBeSelected();
      expect(screen.queryByRole('radio', { name: 'Slovak', ...H })).toBeNull();
    });
  });

  describe('AC-6: the language cannot be saved', () => {
    it('AC-6: the app stays English and the message names the language problem', async () => {
      mockProfile.updateMyLanguage.mockResolvedValue({ ok: false, kind: 'network' });
      await openProfile();
      await fireEvent.press(await screen.findByRole('radio', { name: 'Slovenčina', ...H }));
      await fireEvent.press(button('Save'));

      await waitFor(() =>
        expect(message()).toHaveTextContent('The language could not be saved. Please try again.'),
      );
      expect(tab('My profile')).toBeTruthy();
      expect(tab('My Teams')).toBeTruthy();
      expect(queryTab('Môj profil')).toBeNull();
      expect(button('Save')).toBeTruthy();
    });

    it('AC-6: Slovak stays Slovak when the change to English cannot be saved', async () => {
      saveMemberLanguage('sk');
      mockProfile.updateMyLanguage.mockResolvedValue({ ok: false, kind: 'network' });
      await openProfile();
      await fireEvent.press(await screen.findByRole('radio', { name: 'English', ...H }));
      await fireEvent.press(button('Uložiť'));

      await waitFor(() => expect(message()).toHaveTextContent('Jazyk sa nepodarilo uložiť. Skús to znova.'));
      expect(tab('Môj profil')).toBeTruthy();
      expect(queryTab('My profile')).toBeNull();
    });
  });

  describe('AC-7: no language is kept after logging out', () => {
    it('AC-7: after a Slovak member logs out the log-in screen is English and the next member (English) gets English', async () => {
      saveMemberLanguage('sk');
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      await openProfile();
      await fireEvent.press(await screen.findByRole('button', { name: 'Odhlásiť sa', ...H }));

      // Confirm in the (mocked) dialog by pressing its destructive button.
      const [, , buttons] = alert.mock.calls[0];
      const confirm = (buttons ?? []).find((b) => b.style === 'destructive');
      expect(confirm).toBeTruthy();
      await confirm?.onPress?.();

      expect(await screen.findByRole('header', { name: 'Log in', ...H })).toBeTruthy();
      expect(screen.getByLabelText('E-mail', H)).toBeTruthy();
      expect(screen.queryByText('Prihlásiť sa', H)).toBeNull();
      expect(queryTab('Môj profil')).toBeNull();

      // Another member, saved English, logs in.
      saveMemberLanguage('en');
      await fireEvent.changeText(screen.getByLabelText('E-mail', H), 'other@example.com');
      await fireEvent.changeText(screen.getByLabelText('Password', H), GOOD_PASSWORD);
      await fireEvent.press(screen.getByRole('button', { name: 'Log in', ...H }));

      expect(await screen.findByRole('tab', { name: 'My Teams', ...H })).toBeTruthy();
      expect(tab('Play calendar')).toBeTruthy();
      expect(queryTab('Moje tímy')).toBeNull();
      expect(mockLanguage.getMyLanguage).toHaveBeenCalledTimes(2);
    });
  });

  describe('AC-8: the saved language cannot be read', () => {
    const failures: [string, () => void][] = [
      ['the read returns an error', () => mockLanguage.getMyLanguage.mockResolvedValue({ ok: false })],
      ['the read is rejected', () => mockLanguage.getMyLanguage.mockRejectedValue(new Error('network'))],
      ['the value is missing', () => mockLanguage.getMyLanguage.mockResolvedValue({ ok: true, language: '' })],
      ['the value is unknown', () => mockLanguage.getMyLanguage.mockResolvedValue({ ok: true, language: 'de' })],
    ];

    it.each(failures)('AC-8: when %s, the app is English and can be used', async (_label, fail) => {
      fail();
      await openProfile();

      expect(await screen.findByRole('tab', { name: 'My profile', ...H })).toBeTruthy();
      expect(tab('My Teams')).toBeTruthy();
      expect(queryTab('Môj profil')).toBeNull();
      expect(await screen.findByLabelText('Display name', H)).toBeTruthy();

      // The member can keep using the app: switch tab and back.
      await fireEvent.press(tab('My Teams'));
      expect(tab('My Teams').props.accessibilityState?.selected).toBe(true);
      await fireEvent.press(tab('My profile'));
      expect(await screen.findByLabelText('Display name', H)).toBeTruthy();
    });
  });
});
