import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ProfileSettings } from '../../../src/components/ProfileSettings';
import {
  createProfileMock,
  deferred,
  OWN_PROFILE,
  type LoadResult,
  type SaveResult,
} from '../../helpers/profileMock';

// Mock the profile service and the session at the module boundary: no network.
const mockProfile = createProfileMock();
jest.mock('../../../src/services/profile', () => ({
  getMyProfile: (userId: string) => mockProfile.getMyProfile(userId),
  updateMyUsername: (name: string) => mockProfile.updateMyUsername(name),
  updateMyLanguage: (language: 'en' | 'sk') => mockProfile.updateMyLanguage(language),
  changeMyPassword: (password: string) => mockProfile.changeMyPassword(password),
}));
jest.mock('../../../src/hooks/useSession', () => ({
  useSession: () => ({ session: { user: { id: 'user-1', email: 'anna@example.com' } }, loading: false }),
}));

const GOOD_PASSWORD = 'Sandy#Beach1';
const OTHER_PASSWORD = 'Wave#Rider22';
const CONFIRMATION = /saved|changed|updated/i;

const name = () => screen.getByLabelText('Display name');
const newPassword = () => screen.getByLabelText('New password');
const repeatPassword = () => screen.getByLabelText('Repeat new password');
const save = () => screen.getByRole('button', { name: 'Save' });
const english = () => screen.getByRole('radio', { name: 'English' });
const slovak = () => screen.getByRole('radio', { name: 'Slovenčina' });
const message = () => screen.getByTestId('profile-message');

async function openForm() {
  await render(<ProfileSettings />);
  await screen.findByLabelText('Display name');
}

async function pressSave() {
  await fireEvent.press(save());
}

async function typePasswords(password: string, repeat: string = password) {
  await fireEvent.changeText(newPassword(), password);
  await fireEvent.changeText(repeatPassword(), repeat);
}

function expectNothingSent() {
  expect(mockProfile.updateMyUsername).not.toHaveBeenCalled();
  expect(mockProfile.updateMyLanguage).not.toHaveBeenCalled();
  expect(mockProfile.changeMyPassword).not.toHaveBeenCalled();
}

beforeEach(() => {
  mockProfile.getMyProfile.mockReset();
  mockProfile.updateMyUsername.mockReset();
  mockProfile.updateMyLanguage.mockReset();
  mockProfile.changeMyPassword.mockReset();
  mockProfile.getMyProfile.mockResolvedValue({ ok: true, profile: { ...OWN_PROFILE } });
  mockProfile.updateMyUsername.mockResolvedValue({ ok: true });
  mockProfile.updateMyLanguage.mockResolvedValue({ ok: true });
  mockProfile.changeMyPassword.mockResolvedValue({ ok: true });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('REQ-106: Edit display name, language and password on My profile', () => {
  describe('AC-1: the loaded form', () => {
    it('AC-1: shows the display name filled with the current name, empty hidden password fields and a Save button', async () => {
      await openForm();
      expect(mockProfile.getMyProfile).toHaveBeenCalledWith('user-1');
      expect(name()).toHaveDisplayValue(OWN_PROFILE.username);
      expect(newPassword()).toHaveDisplayValue('');
      expect(repeatPassword()).toHaveDisplayValue('');
      expect(newPassword().props.secureTextEntry).toBe(true);
      expect(repeatPassword().props.secureTextEntry).toBe(true);
      expect(save()).toBeTruthy();
    });

    it('AC-1: offers English and Slovak with English selected for a member whose language is English', async () => {
      await openForm();
      expect(english()).toBeSelected();
      expect(slovak()).not.toBeSelected();
    });

    it('AC-1: selects Slovak when the member saved Slovak before', async () => {
      mockProfile.getMyProfile.mockResolvedValue({ ok: true, profile: { username: 'Anna_B', language: 'sk' } });
      await openForm();
      expect(slovak()).toBeSelected();
      expect(english()).not.toBeSelected();
    });

    it('AC-1: never shows or asks for the current password', async () => {
      await openForm();
      expect(screen.queryByLabelText(/current password|old password/i)).toBeNull();
      expect(screen.queryByText(/current password|old password/i)).toBeNull();
    });
  });

  describe('AC-2: Save is disabled without a change', () => {
    it('AC-2: Save is disabled when nothing was changed', async () => {
      await openForm();
      expect(save()).toBeDisabled();
    });

    it('AC-2: Save stays disabled when only spaces were typed around the same name', async () => {
      await openForm();
      await fireEvent.changeText(name(), `   ${OWN_PROFILE.username}  `);
      expect(save()).toBeDisabled();
    });

    it('AC-2: Save becomes enabled by a different name, by the other language or by typing a password, and disabled again when the change is undone', async () => {
      await openForm();
      await fireEvent.changeText(name(), 'Anna_Sun');
      expect(save()).toBeEnabled();
      await fireEvent.changeText(name(), OWN_PROFILE.username);
      expect(save()).toBeDisabled();

      await fireEvent.press(slovak());
      expect(save()).toBeEnabled();
      await fireEvent.press(english());
      expect(save()).toBeDisabled();

      await fireEvent.changeText(newPassword(), 'a');
      expect(save()).toBeEnabled();
      await fireEvent.changeText(newPassword(), '');
      expect(save()).toBeDisabled();
    });
  });

  describe('AC-3: only the display name changed', () => {
    it('AC-3: sends only the trimmed new name, shows it with a confirmation and sends no language or password change', async () => {
      await openForm();
      await fireEvent.changeText(name(), '  Anna_Sun  ');
      await pressSave();

      await waitFor(() => expect(mockProfile.updateMyUsername).toHaveBeenCalledTimes(1));
      expect(mockProfile.updateMyUsername).toHaveBeenCalledWith('Anna_Sun');
      expect(mockProfile.updateMyLanguage).not.toHaveBeenCalled();
      expect(mockProfile.changeMyPassword).not.toHaveBeenCalled();
      await waitFor(() => expect(message()).toHaveTextContent(CONFIRMATION));
      expect(name()).toHaveDisplayValue('Anna_Sun');
      expect(save()).toBeDisabled();
    });
  });

  describe('AC-4: invalid or taken display name', () => {
    it.each([
      ['2 characters', 'ab'],
      ['2 characters between spaces', '   ab   '],
      ['21 characters', 'a'.repeat(21)],
      ['21 characters between spaces', `  ${'b'.repeat(21)}  `],
    ])('AC-4: a name with %s is not saved and a message says why', async (_label, typed) => {
      await openForm();
      await fireEvent.changeText(name(), typed);
      await pressSave();

      expect(await screen.findByTestId('profile-error-name')).toHaveTextContent(
        'The username needs 3 to 20 characters.',
      );
      expect(mockProfile.updateMyUsername).not.toHaveBeenCalled();
      expect(name()).toHaveDisplayValue(typed);
    });

    it.each([
      ['3 characters', 'abc'],
      ['20 characters', 'c'.repeat(20)],
      ['20 characters between spaces', ` ${'d'.repeat(20)} `],
    ])('AC-4: a name with %s is accepted', async (_label, typed) => {
      await openForm();
      await fireEvent.changeText(name(), typed);
      await pressSave();

      await waitFor(() => expect(mockProfile.updateMyUsername).toHaveBeenCalledWith(typed.trim()));
      expect(screen.queryByTestId('profile-error-name')).toBeNull();
    });

    it('AC-4: a name used by another member is not saved and the message next to the field says it is taken', async () => {
      mockProfile.updateMyUsername.mockResolvedValue({ ok: false, kind: 'username_taken' });
      await openForm();
      await fireEvent.changeText(name(), 'Bob_B');
      await pressSave();

      expect(await screen.findByTestId('profile-error-name')).toHaveTextContent(/taken/i);
      expect(name()).toHaveDisplayValue('Bob_B');
      expect(save()).toBeEnabled();
    });

    it('AC-4: keeping my own name in different letter case is sent and not reported as taken', async () => {
      await openForm();
      await fireEvent.changeText(name(), OWN_PROFILE.username.toLowerCase());
      expect(save()).toBeEnabled();
      await pressSave();

      await waitFor(() =>
        expect(mockProfile.updateMyUsername).toHaveBeenCalledWith(OWN_PROFILE.username.toLowerCase()),
      );
      expect(screen.queryByTestId('profile-error-name')).toBeNull();
      await waitFor(() => expect(message()).toHaveTextContent(CONFIRMATION));
    });
  });

  describe('AC-5: language', () => {
    it('AC-5: saves only the language, keeps it selected and confirms', async () => {
      await openForm();
      await fireEvent.press(slovak());
      await pressSave();

      await waitFor(() => expect(mockProfile.updateMyLanguage).toHaveBeenCalledTimes(1));
      expect(mockProfile.updateMyLanguage).toHaveBeenCalledWith('sk');
      expect(mockProfile.updateMyUsername).not.toHaveBeenCalled();
      expect(mockProfile.changeMyPassword).not.toHaveBeenCalled();
      await waitFor(() => expect(message()).toHaveTextContent(CONFIRMATION));
      expect(slovak()).toBeSelected();
      expect(english()).not.toBeSelected();
      expect(save()).toBeDisabled();
    });

    it('AC-5: can go back from Slovak to English', async () => {
      mockProfile.getMyProfile.mockResolvedValue({ ok: true, profile: { username: 'Anna_B', language: 'sk' } });
      await openForm();
      await fireEvent.press(english());
      await pressSave();

      await waitFor(() => expect(mockProfile.updateMyLanguage).toHaveBeenCalledWith('en'));
      expect(english()).toBeSelected();
    });
  });

  describe('AC-6: password change', () => {
    it('AC-6: changes only the password through the service, clears both fields and confirms', async () => {
      await openForm();
      await typePasswords(GOOD_PASSWORD);
      await pressSave();

      await waitFor(() => expect(mockProfile.changeMyPassword).toHaveBeenCalledTimes(1));
      expect(mockProfile.changeMyPassword).toHaveBeenCalledWith(GOOD_PASSWORD);
      expect(mockProfile.updateMyUsername).not.toHaveBeenCalled();
      expect(mockProfile.updateMyLanguage).not.toHaveBeenCalled();
      await waitFor(() => expect(message()).toHaveTextContent(CONFIRMATION));
      expect(newPassword()).toHaveDisplayValue('');
      expect(repeatPassword()).toHaveDisplayValue('');
      expect(save()).toBeDisabled();
    });

    it('AC-6: the password appears nowhere in screen text and nowhere in the logs', async () => {
      const logs = [
        jest.spyOn(console, 'log').mockImplementation(() => undefined),
        jest.spyOn(console, 'warn').mockImplementation(() => undefined),
        jest.spyOn(console, 'error').mockImplementation(() => undefined),
        jest.spyOn(console, 'info').mockImplementation(() => undefined),
      ];
      await openForm();
      await typePasswords(GOOD_PASSWORD);
      await pressSave();
      await waitFor(() => expect(mockProfile.changeMyPassword).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(message()).toHaveTextContent(CONFIRMATION));

      expect(screen.queryByText(GOOD_PASSWORD, { exact: false })).toBeNull();
      expect(JSON.stringify(screen.toJSON())).not.toContain(GOOD_PASSWORD);
      for (const spy of logs) {
        expect(JSON.stringify(spy.mock.calls)).not.toContain(GOOD_PASSWORD);
      }
    });

    it('AC-6: a password that meets every registration rule is accepted (exactly 8 characters)', async () => {
      await openForm();
      await typePasswords('Ab1!cdef');
      await pressSave();
      await waitFor(() => expect(mockProfile.changeMyPassword).toHaveBeenCalledWith('Ab1!cdef'));
    });
  });

  describe('AC-7: invalid password input saves nothing', () => {
    it.each([
      ['too short', 'Ab1!cde', 'Ab1!cde', 'The password needs at least 8 characters.'],
      ['no capital letter', 'sandy#beach1', 'sandy#beach1', 'The password needs a capital letter.'],
      ['no small letter', 'SANDY#BEACH1', 'SANDY#BEACH1', 'The password needs a small letter.'],
      ['no number', 'Sandy#Beach', 'Sandy#Beach', 'The password needs a number.'],
      ['no special character', 'SandyBeach1', 'SandyBeach1', 'The password needs a special character.'],
      ['the repeat differs', GOOD_PASSWORD, OTHER_PASSWORD, 'The passwords do not match.'],
      ['only the new password is filled', GOOD_PASSWORD, '', 'Please repeat the password.'],
      ['only the repeat is filled', '', GOOD_PASSWORD, 'Please enter a password.'],
    ])(
      'AC-7: when %s, nothing is saved for any field and the message says what is wrong',
      async (_label, password, repeat, expected) => {
        await openForm();
        // Other fields are changed too: they must not be saved either.
        await fireEvent.changeText(name(), 'Anna_Sun');
        await fireEvent.press(slovak());
        await typePasswords(password, repeat);
        await pressSave();

        expect(await screen.findByTestId('profile-error-password')).toHaveTextContent(expected);
        expectNothingSent();
        expect(name()).toHaveDisplayValue('Anna_Sun');
        expect(slovak()).toBeSelected();
      },
    );

    it('AC-7: a name error also saves nothing for the other fields', async () => {
      await openForm();
      await fireEvent.changeText(name(), 'ab');
      await fireEvent.press(slovak());
      await typePasswords(GOOD_PASSWORD);
      await pressSave();

      expect(await screen.findByTestId('profile-error-name')).toBeTruthy();
      expectNothingSent();
    });
  });

  describe('AC-8: partial failure', () => {
    it('AC-8: when the name fails, language and password are saved and shown as saved, the name keeps what was typed and Save can retry only the name', async () => {
      mockProfile.updateMyUsername.mockResolvedValueOnce({ ok: false, kind: 'network' });
      await openForm();
      await fireEvent.changeText(name(), 'Anna_Sun');
      await fireEvent.press(slovak());
      await typePasswords(GOOD_PASSWORD);
      await pressSave();

      await waitFor(() => expect(mockProfile.changeMyPassword).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(message()).toHaveTextContent(/name/i));
      expect(mockProfile.updateMyLanguage).toHaveBeenCalledWith('sk');
      expect(slovak()).toBeSelected();
      expect(newPassword()).toHaveDisplayValue('');
      expect(repeatPassword()).toHaveDisplayValue('');
      expect(name()).toHaveDisplayValue('Anna_Sun');
      expect(save()).toBeEnabled();

      // Retry: only the name is sent again.
      await pressSave();
      await waitFor(() => expect(mockProfile.updateMyUsername).toHaveBeenCalledTimes(2));
      expect(mockProfile.updateMyUsername).toHaveBeenLastCalledWith('Anna_Sun');
      expect(mockProfile.updateMyLanguage).toHaveBeenCalledTimes(1);
      expect(mockProfile.changeMyPassword).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(save()).toBeDisabled());
    });

    it('AC-8: when the language fails, name and password are saved, the language message is shown and the choice stays selected', async () => {
      mockProfile.updateMyLanguage.mockResolvedValueOnce({ ok: false, kind: 'network' });
      await openForm();
      await fireEvent.changeText(name(), 'Anna_Sun');
      await fireEvent.press(slovak());
      await typePasswords(GOOD_PASSWORD);
      await pressSave();

      await waitFor(() => expect(mockProfile.changeMyPassword).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(message()).toHaveTextContent(/language/i));
      expect(mockProfile.updateMyUsername).toHaveBeenCalledWith('Anna_Sun');
      expect(name()).toHaveDisplayValue('Anna_Sun');
      expect(slovak()).toBeSelected();
      expect(save()).toBeEnabled();
    });

    it('AC-8: when the password fails, name and language are saved, the password message never shows the password and both fields keep what was typed', async () => {
      mockProfile.changeMyPassword.mockResolvedValueOnce({ ok: false, kind: 'network' });
      await openForm();
      await fireEvent.changeText(name(), 'Anna_Sun');
      await fireEvent.press(slovak());
      await typePasswords(GOOD_PASSWORD);
      await pressSave();

      await waitFor(() => expect(mockProfile.updateMyUsername).toHaveBeenCalledWith('Anna_Sun'));
      await waitFor(() => expect(message()).toHaveTextContent(/password/i));
      expect(mockProfile.updateMyLanguage).toHaveBeenCalledWith('sk');
      expect(screen.queryByText(GOOD_PASSWORD, { exact: false })).toBeNull();
      expect(newPassword()).toHaveDisplayValue(GOOD_PASSWORD);
      expect(repeatPassword()).toHaveDisplayValue(GOOD_PASSWORD);
      expect(save()).toBeEnabled();

      // Retry: only the password is sent again.
      await pressSave();
      await waitFor(() => expect(mockProfile.changeMyPassword).toHaveBeenCalledTimes(2));
      expect(mockProfile.updateMyUsername).toHaveBeenCalledTimes(1);
      expect(mockProfile.updateMyLanguage).toHaveBeenCalledTimes(1);
    });

    it('AC-8: when a single change fails, it is named in a message and Save stays usable', async () => {
      mockProfile.updateMyLanguage.mockResolvedValueOnce({ ok: false, kind: 'network' });
      await openForm();
      await fireEvent.press(slovak());
      await pressSave();

      await waitFor(() => expect(message()).toHaveTextContent(/language/i));
      expect(slovak()).toBeSelected();
      expect(save()).toBeEnabled();
      await pressSave();
      await waitFor(() => expect(mockProfile.updateMyLanguage).toHaveBeenCalledTimes(2));
    });
  });

  describe('AC-9: loading, load error and double press', () => {
    it('AC-9: shows a loading indicator and no form while the profile loads', async () => {
      const pending = deferred<LoadResult>();
      mockProfile.getMyProfile.mockReturnValue(pending.promise);
      await render(<ProfileSettings />);

      expect(screen.getByTestId('profile-loading')).toBeTruthy();
      expect(screen.queryByLabelText('Display name')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();

      pending.resolve({ ok: true, profile: { ...OWN_PROFILE } });
      expect(await screen.findByLabelText('Display name')).toBeTruthy();
      expect(screen.queryByTestId('profile-loading')).toBeNull();
    });

    it('AC-9: when the profile cannot be loaded, the form is hidden and an error with "Try again" is shown', async () => {
      mockProfile.getMyProfile.mockResolvedValue({ ok: false, kind: 'network' });
      await render(<ProfileSettings />);

      expect(await screen.findByTestId('profile-load-error')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
      expect(screen.queryByLabelText('Display name')).toBeNull();
      expect(screen.queryByLabelText('New password')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
      expect(screen.queryByTestId('profile-loading')).toBeNull();
    });

    it('AC-9: "Try again" loads the profile again and then shows the form', async () => {
      mockProfile.getMyProfile.mockResolvedValueOnce({ ok: false, kind: 'network' });
      await render(<ProfileSettings />);
      await fireEvent.press(await screen.findByRole('button', { name: 'Try again' }));

      expect(await screen.findByLabelText('Display name')).toHaveDisplayValue(OWN_PROFILE.username);
      expect(mockProfile.getMyProfile).toHaveBeenCalledTimes(2);
      expect(screen.queryByTestId('profile-load-error')).toBeNull();
    });

    it('AC-9: pressing Save twice quickly saves only once', async () => {
      const pending = deferred<SaveResult>();
      mockProfile.updateMyUsername.mockReturnValue(pending.promise);
      await openForm();
      await fireEvent.changeText(name(), 'Anna_Sun');
      await fireEvent.press(save());
      await fireEvent.press(save());

      pending.resolve({ ok: true });
      await waitFor(() => expect(message()).toHaveTextContent(CONFIRMATION));
      expect(mockProfile.updateMyUsername).toHaveBeenCalledTimes(1);
    });
  });
});
