import { render, within } from '@testing-library/react-native';
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { RegistrationForm } from '../../../src/components/RegistrationForm';
import { createAuthMock, FAKE_SESSION } from '../../helpers/authMock';
import {
  fillOf,
  guaranteedHeight,
  hasNoOldBlue,
  hasSolidVariantC,
  isHexNotOldBlue,
  lookSignature,
  usesVariantC,
} from '../../helpers/buttonLook';

const APP_DIR = './src/app';
const H = { hidden: true } as const;

const mockAuth = createAuthMock();
const mockSignUp = jest.fn();
const mockRpc = jest.fn();
jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => ({ auth: { ...mockAuth, signUp: mockSignUp }, rpc: mockRpc }),
}));

beforeEach(() => {
  mockAuth.__setSession(null);
  mockAuth.signInWithPassword.mockClear();
  mockSignUp.mockReset();
  mockRpc.mockReset();
  mockRpc.mockResolvedValue({ data: true, error: null });
  mockSignUp.mockResolvedValue({ data: { user: { identities: [{ id: 'x' }] } }, error: null });
});

/** A promise that never settles: the screen stays in its "busy" state. */
const never = () => new Promise<never>(() => undefined);

describe('REQ-126: New-look colours on buttons (Log-in, Register, log-out)', () => {
  describe('Log-in screen', () => {
    async function openLogin() {
      await renderRouter(APP_DIR);
      await screen.findByRole('button', { name: 'Log in', ...H });
    }

    it('AC-1: the log-in button has no old blue background and a solid variant C fill; its name and height are unchanged', async () => {
      await openLogin();
      const button = screen.getByRole('button', { name: 'Log in', ...H });
      expect(hasNoOldBlue(button)).toBe(true);
      expect(hasSolidVariantC(button)).toBe(true);
      expect(guaranteedHeight(button)).toBeGreaterThanOrEqual(44);
      expect(within(button).getByText('Log in', H)).toBeTruthy();
    });

    it('AC-1: every other button on the log-in screen has no old blue background and uses a variant C colour', async () => {
      await openLogin();
      const buttons = screen.getAllByRole('button', H);
      expect(buttons.length).toBeGreaterThanOrEqual(2); // Log in, Show password
      for (const button of buttons) {
        expect(hasNoOldBlue(button)).toBe(true);
        expect(usesVariantC(button)).toBe(true);
        expect(guaranteedHeight(button)).toBeGreaterThanOrEqual(44);
      }
      expect(screen.getByRole('button', { name: 'Show password', ...H })).toBeTruthy();
    });

    it('AC-7: while logging in, the disabled log-in button has a muted colour that differs from the enabled one', async () => {
      await openLogin();
      const enabled = fillOf(screen.getByRole('button', { name: 'Log in', ...H }));
      mockAuth.signInWithPassword.mockReturnValueOnce(never());
      await fireEvent.changeText(screen.getByLabelText('E-mail', H), 'member@example.com');
      await fireEvent.changeText(screen.getByLabelText('Password', H), 'secret-pass-1');
      await fireEvent.press(screen.getByRole('button', { name: 'Log in', ...H }));
      const disabled = screen.getByRole('button', { name: 'Log in', ...H });
      expect(disabled.props.accessibilityState?.disabled ?? disabled.props['aria-disabled']).toBeTruthy();
      expect(isHexNotOldBlue(fillOf(disabled))).toBe(true);
      expect(fillOf(disabled)).not.toBe(enabled);
      expect(isHexNotOldBlue(enabled)).toBe(true);
      expect(guaranteedHeight(disabled)).toBeGreaterThanOrEqual(44);
    });
  });

  describe('Register screen', () => {
    async function openRegister() {
      await render(<RegistrationForm />);
    }

    async function fillValid() {
      const values: [string, string][] = [
        ['Username', 'anna_b'],
        ['E-mail', 'anna@example.com'],
        ['Phone number', '+421900123456'],
        ['Password', 'Sandy#Beach1'],
        ['Repeat password', 'Sandy#Beach1'],
      ];
      for (const [label, value] of values) await fireEvent.changeText(screen.getByLabelText(label, H), value);
      await fireEvent.press(screen.getByRole('checkbox', H));
    }

    it('AC-2: the register button has no old blue background and a solid variant C fill; its name and height are unchanged', async () => {
      await openRegister();
      const button = screen.getByRole('button', { name: 'Register', ...H });
      expect(hasNoOldBlue(button)).toBe(true);
      expect(hasSolidVariantC(button)).toBe(true);
      expect(guaranteedHeight(button)).toBeGreaterThanOrEqual(44);
      expect(screen.getAllByText('Register', H).length).toBeGreaterThanOrEqual(1);
    });

    it('AC-2: every button on the register screen has no old blue background and uses a variant C colour', async () => {
      await openRegister();
      const buttons = screen.getAllByRole('button', H);
      expect(buttons.length).toBeGreaterThanOrEqual(1);
      for (const button of buttons) {
        expect(hasNoOldBlue(button)).toBe(true);
        expect(usesVariantC(button)).toBe(true);
        expect(guaranteedHeight(button)).toBeGreaterThanOrEqual(44);
      }
    });

    it('AC-2: the consent check box has no old blue anywhere (also when ticked)', async () => {
      await openRegister();
      expect(hasNoOldBlue(screen.getByRole('checkbox', H))).toBe(true);
      await fireEvent.press(screen.getByRole('checkbox', H));
      expect(hasNoOldBlue(screen.getByRole('checkbox', H))).toBe(true);
    });

    it('AC-6: a ticked consent check box uses a variant C colour and differs from the unticked one by more than colour', async () => {
      await openRegister();
      const before = screen.getByRole('checkbox', H);
      expect(before.props.accessibilityState?.checked).toBe(false);
      const unticked = lookSignature(before);
      await fireEvent.press(before);
      const ticked = screen.getByRole('checkbox', H);
      expect(ticked.props.accessibilityState?.checked).toBe(true);
      expect(hasNoOldBlue(ticked)).toBe(true);
      expect(usesVariantC(ticked)).toBe(true);
      expect(lookSignature(ticked)).not.toBe(unticked);
    });

    it('AC-7: while registering, the disabled register button has a muted colour that differs from the enabled one', async () => {
      await openRegister();
      const enabled = fillOf(screen.getByRole('button', { name: 'Register', ...H }));
      mockSignUp.mockReturnValueOnce(never());
      await fillValid();
      await fireEvent.press(screen.getByRole('button', { name: 'Register', ...H }));
      const disabled = screen.getByRole('button', { name: 'Register', ...H });
      expect(disabled.props.accessibilityState?.disabled ?? disabled.props['aria-disabled']).toBeTruthy();
      expect(isHexNotOldBlue(fillOf(disabled))).toBe(true);
      expect(fillOf(disabled)).not.toBe(enabled);
      expect(isHexNotOldBlue(enabled)).toBe(true);
      expect(guaranteedHeight(disabled)).toBeGreaterThanOrEqual(44);
    });
  });

  describe('Log-out button', () => {
    it('AC-3: the log-out button has no old blue background and a solid variant C fill; its name and height are unchanged', async () => {
      mockAuth.__setSession(FAKE_SESSION);
      await renderRouter(APP_DIR, { initialUrl: '/my-profile' });
      const button = await screen.findByRole('button', { name: 'Log out', ...H });
      expect(hasNoOldBlue(button)).toBe(true);
      expect(hasSolidVariantC(button)).toBe(true);
      expect(guaranteedHeight(button)).toBeGreaterThanOrEqual(44);
      expect(screen.getByText('Log out', H)).toBeTruthy();
    });
  });
});
