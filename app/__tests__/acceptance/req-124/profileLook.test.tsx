import { StyleSheet } from 'react-native';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { createAuthMock, FAKE_SESSION } from '../../helpers/authMock';
import {
  fillOf,
  fillsBelow,
  guaranteedHeight,
  hasNoOldBlue,
  hasSolidVariantC,
  isHexNotOldBlue,
  lookSignature,
  OLD_BLUE,
} from '../../helpers/buttonLook';
import { createLanguageMock } from '../../helpers/languageMock';
import { createProfileMock, OWN_PROFILE } from '../../helpers/profileMock';

const APP_DIR = './src/app';
const H = { hidden: true } as const;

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

type Node = { props: Record<string, unknown>; children?: unknown };
const OLD = OLD_BLUE.toLowerCase();

const styleOf = (node: Node): Record<string, unknown> =>
  (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;

const lower = (v: unknown) => (typeof v === 'string' ? v.toLowerCase() : undefined);

/** Every `color` prop and every colour in a style of the element and everything below it. */
function allColours(node: Node): string[] {
  const s = styleOf(node);
  const own = [node.props.color, s.color, s.borderColor, s.backgroundColor, s.tintColor]
    .map(lower)
    .filter((c): c is string => c !== undefined);
  const kids = ((node.children as unknown[]) ?? []).flatMap((c) =>
    typeof c === 'object' && c !== null && 'props' in c ? allColours(c as Node) : [],
  );
  return [...own, ...kids];
}

const button = (name: string) => screen.getByRole('button', { name, ...H });
const radio = (name: string) => screen.getByRole('radio', { name, ...H });
const isDisabled = (n: Node) =>
  Boolean((n.props.accessibilityState as { disabled?: boolean } | undefined)?.disabled ?? n.props['aria-disabled']);

async function openProfile() {
  await renderRouter(APP_DIR, { initialUrl: '/my-profile' });
}

async function openForm() {
  await openProfile();
  await screen.findByLabelText('Display name', H);
}

beforeEach(() => {
  mockAuth.__setSession(FAKE_SESSION);
  mockAuth.signOut.mockClear();
  mockProfile.getMyProfile.mockReset();
  mockProfile.updateMyUsername.mockReset();
  mockProfile.updateMyLanguage.mockReset();
  mockProfile.changeMyPassword.mockReset();
  mockLanguage.getMyLanguage.mockReset();
  mockProfile.updateMyUsername.mockResolvedValue({ ok: true });
  mockProfile.updateMyLanguage.mockResolvedValue({ ok: true });
  mockProfile.changeMyPassword.mockResolvedValue({ ok: true });
  mockLanguage.getMyLanguage.mockResolvedValue({ ok: true, language: 'en' });
  mockProfile.getMyProfile.mockResolvedValue({ ok: true, profile: { ...OWN_PROFILE } });
});

describe('REQ-124: Show My profile in the new look', () => {
  describe('AC-1: centred title', () => {
    it('AC-1: the title "My profile" is centred in English', async () => {
      await openForm();
      const title = screen.getByRole('header', { name: 'My profile', ...H });
      expect(styleOf(title).textAlign).toBe('center');
    });

    it('AC-1: the title "Môj profil" is centred in Slovak', async () => {
      mockLanguage.getMyLanguage.mockResolvedValue({ ok: true, language: 'sk' });
      mockProfile.getMyProfile.mockResolvedValue({ ok: true, profile: { ...OWN_PROFILE, language: 'sk' } });
      await openProfile();
      const title = await screen.findByRole('header', { name: 'Môj profil', ...H });
      expect(styleOf(title).textAlign).toBe('center');
    });
  });

  describe('AC-2: Save button', () => {
    it('AC-2: Save has its own solid fill of navy or coral, no old blue anywhere in it, and a height of at least 44', async () => {
      await openForm();
      await fireEvent.changeText(screen.getByLabelText('Display name', H), 'Anna_Z');
      const save = button('Save');
      expect(isDisabled(save)).toBe(false);
      expect(hasSolidVariantC(save)).toBe(true);
      expect(hasNoOldBlue(save)).toBe(true);
      expect(guaranteedHeight(save)).toBeGreaterThanOrEqual(44);
    });
  });

  describe('AC-3: Log out button', () => {
    it('AC-3: Log out has its own solid fill of navy or coral, no old blue anywhere in it, and a height of at least 44', async () => {
      await openForm();
      const logout = button('Log out');
      expect(hasSolidVariantC(logout)).toBe(true);
      expect(hasNoOldBlue(logout)).toBe(true);
      expect(guaranteedHeight(logout)).toBeGreaterThanOrEqual(44);
    });
  });

  describe('AC-4: language choices', () => {
    it('AC-4: neither choice has the old blue as background or border colour', async () => {
      await openForm();
      for (const name of ['English', 'Slovenčina']) {
        const choice = radio(name);
        expect(hasNoOldBlue(choice)).toBe(true);
        expect(lower(styleOf(choice).borderColor)).not.toBe(OLD);
      }
    });

    it('AC-4: the selected choice has a solid navy or coral fill, keeps role radio and its selected state', async () => {
      await openForm();
      expect(hasSolidVariantC(radio('English'))).toBe(true);
      expect(radio('English')).toBeSelected();
      expect(radio('Slovenčina')).not.toBeSelected();
      expect(hasSolidVariantC(radio('Slovenčina'))).toBe(false);
    });

    it('AC-4: selected and not selected differ by more than colour, also after the choice changes', async () => {
      await openForm();
      // The signature holds the label text too; remove only the label so the two choices can be compared.
      const sig = (name: string) => lookSignature(radio(name)).split(`text:${name}`).join('text:LABEL');
      const selected = sig('English');
      const notSelected = sig('Slovenčina');
      expect(selected).not.toBe(notSelected);

      await fireEvent.press(radio('Slovenčina'));
      expect(radio('Slovenčina')).toBeSelected();
      expect(radio('English')).not.toBeSelected();
      expect(hasSolidVariantC(radio('Slovenčina'))).toBe(true);
      expect(hasNoOldBlue(radio('Slovenčina'))).toBe(true);
      expect(lower(styleOf(radio('Slovenčina')).borderColor)).not.toBe(OLD);
      expect(sig('Slovenčina')).toBe(selected);
      expect(sig('English')).toBe(notSelected);
    });
  });

  describe('AC-5: Save button disabled', () => {
    it('AC-5: with nothing changed Save is disabled and has a hex fill that is not the old blue and differs from the enabled one', async () => {
      await openForm();
      const disabled = button('Save');
      expect(isDisabled(disabled)).toBe(true);
      const disabledFill = fillOf(disabled);
      expect(isHexNotOldBlue(disabledFill)).toBe(true);

      await fireEvent.changeText(screen.getByLabelText('Display name', H), 'Anna_Z');
      const enabled = button('Save');
      expect(isDisabled(enabled)).toBe(false);
      expect(isHexNotOldBlue(fillOf(enabled))).toBe(true);
      expect(fillOf(enabled)).not.toBe(disabledFill);
    });

    it('AC-5: while Save is running it is disabled and its fill differs from the enabled one', async () => {
      mockProfile.updateMyUsername.mockReturnValue(new Promise(() => undefined));
      await openForm();
      await fireEvent.changeText(screen.getByLabelText('Display name', H), 'Anna_Z');
      const enabledFill = fillOf(button('Save'));

      await fireEvent.press(button('Save'));
      // The accessible name stays "Save" while saving (REQ-106 AC-9 finds the button by it).
      const running = button('Save');
      expect(isDisabled(running)).toBe(true);
      expect(isHexNotOldBlue(fillOf(running))).toBe(true);
      expect(fillOf(running)).not.toBe(enabledFill);
      expect(guaranteedHeight(running)).toBeGreaterThanOrEqual(44);
    });
  });

  describe('AC-6: load error and loading', () => {
    it('AC-6: "Try again" has a solid navy or coral fill and no old blue; Log out is still visible', async () => {
      mockProfile.getMyProfile.mockResolvedValue({ ok: false, kind: 'network' });
      await openProfile();
      const tryAgain = await screen.findByRole('button', { name: 'Try again', ...H });
      expect(hasSolidVariantC(tryAgain)).toBe(true);
      expect(hasNoOldBlue(tryAgain)).toBe(true);
      expect(guaranteedHeight(tryAgain)).toBeGreaterThanOrEqual(44);
      expect(button('Log out')).toBeTruthy();
    });

    it('AC-6: while loading, the loading indicator is not the old blue and Log out is still visible', async () => {
      mockProfile.getMyProfile.mockReturnValue(new Promise(() => undefined));
      await openProfile();
      const spinner = await screen.findByTestId('profile-loading', H);
      expect(lower(spinner.props.color)).not.toBe(OLD);
      expect(allColours(spinner as Node)).not.toContain(OLD);
      expect(button('Log out')).toBeTruthy();
    });
  });

  describe('AC-7: text inputs', () => {
    it.each(['Display name', 'New password', 'Repeat new password'])(
      'AC-7: the input "%s" uses no old blue as border or text colour and keeps its label',
      async (label) => {
        await openForm();
        const input = screen.getByLabelText(label, H);
        const style = styleOf(input);
        expect(lower(style.borderColor)).not.toBe(OLD);
        expect(lower(style.color)).not.toBe(OLD);
        expect(allColours(input as Node)).not.toContain(OLD);
      },
    );

    it('AC-7: error text and the result message keep their test ids, texts and no old blue', async () => {
      await openForm();
      await fireEvent.changeText(screen.getByLabelText('New password', H), 'Sandy#Beach1');
      await fireEvent.changeText(screen.getByLabelText('Repeat new password', H), 'Other#Beach2');
      await fireEvent.press(button('Save'));
      const error = await screen.findByTestId('profile-error-password', H);
      expect(error).toBeTruthy();
      expect(allColours(error as Node)).not.toContain(OLD);

      await fireEvent.changeText(screen.getByLabelText('Repeat new password', H), 'Sandy#Beach1');
      await fireEvent.press(button('Save'));
      const message = await screen.findByTestId('profile-message', H);
      expect(message).toHaveTextContent(/saved/i);
      expect(allColours(message as Node)).not.toContain(OLD);
    });

    it('AC-7: nothing in the profile form uses the old blue as a background', async () => {
      await openForm();
      for (const name of ['Save', 'Log out']) expect(fillsBelow(button(name))).not.toContain(OLD);
      for (const name of ['English', 'Slovenčina']) expect(fillsBelow(radio(name))).not.toContain(OLD);
    });
  });

  describe('AC-8: behaviour unchanged', () => {
    it('AC-8: saving a new name sends it and shows the confirmation', async () => {
      await openForm();
      await fireEvent.changeText(screen.getByLabelText('Display name', H), 'Anna_Z');
      await fireEvent.press(button('Save'));
      await waitFor(() => expect(mockProfile.updateMyUsername).toHaveBeenCalledWith('Anna_Z'));
      expect(await screen.findByTestId('profile-message', H)).toHaveTextContent(/saved/i);
    });

    it('AC-8: saving a new language sends it', async () => {
      await openForm();
      await fireEvent.press(radio('Slovenčina'));
      await fireEvent.press(button('Save'));
      await waitFor(() => expect(mockProfile.updateMyLanguage).toHaveBeenCalledWith('sk'));
    });

    it('AC-8: a password change is sent when both fields match', async () => {
      await openForm();
      await fireEvent.changeText(screen.getByLabelText('New password', H), 'Sandy#Beach1');
      await fireEvent.changeText(screen.getByLabelText('Repeat new password', H), 'Sandy#Beach1');
      await fireEvent.press(button('Save'));
      await waitFor(() => expect(mockProfile.changeMyPassword).toHaveBeenCalledWith('Sandy#Beach1'));
    });

    it('AC-8: "Try again" loads the profile again and shows the form', async () => {
      mockProfile.getMyProfile.mockResolvedValueOnce({ ok: false, kind: 'network' });
      await openProfile();
      await fireEvent.press(await screen.findByRole('button', { name: 'Try again', ...H }));
      expect(await screen.findByLabelText('Display name', H)).toHaveDisplayValue(OWN_PROFILE.username);
      expect(mockProfile.getMyProfile).toHaveBeenCalledTimes(2);
    });
  });
});
