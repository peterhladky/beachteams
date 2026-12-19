import { act } from '@testing-library/react-native';
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { backend, pickerControl } from '../../helpers/teamsMock';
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

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/teamsMock').backend.client,
}));
jest.mock('@react-native-community/datetimepicker', () => require('../../helpers/teamsMock').pickerModule());

const ANNA = { id: 'u-anna', username: 'Anna' };
const realRpc = backend.rpc.getMockImplementation()!;

beforeEach(() => {
  jest.useFakeTimers();
  backend.reset();
  backend.state.directory = [ANNA];
});

afterEach(() => {
  jest.useRealTimers();
});

async function openForm() {
  await renderRouter(APP_DIR, { initialUrl: '/my-teams' });
  await fireEvent.press(await screen.findByRole('button', { name: 'Add Team', ...H }));
  await screen.findByLabelText('Place', H);
}

async function pick(field: RegExp, date: Date) {
  pickerControl.next = date;
  await fireEvent.press(screen.getByRole('button', { name: field, ...H }));
  const confirm = screen.queryByRole('button', { name: 'Confirm picker', ...H });
  if (confirm) await fireEvent.press(confirm);
}

async function fillValidForm() {
  await fireEvent.press(screen.getByRole('radio', { name: 'Summer', ...H }));
  await fireEvent.changeText(screen.getByLabelText('Place', H), 'Slávia');
  await fireEvent.changeText(screen.getByLabelText('Court', H), '3');
  await fireEvent.press(screen.getByRole('radio', { name: 'Monday', ...H }));
  await pick(/^Start time/, new Date(2026, 0, 15, 18, 0));
  await pick(/^End time/, new Date(2026, 0, 15, 19, 30));
  await pick(/^Season start date/, new Date(2026, 4, 1, 12, 0));
  await pick(/^Season end date/, new Date(2026, 8, 30, 12, 0));
}

async function settle() {
  await act(async () => {
    jest.advanceTimersByTime(1500);
  });
}

/** Every button of the form, with the check that is the same for all of them. */
function expectAllButtonsNewLook() {
  // "Confirm picker" belongs to the test double of the date picker, not to the app.
  const buttons = screen.getAllByRole('button', H).filter((b) => b.props.accessibilityLabel !== 'Confirm picker');
  expect(buttons.length).toBeGreaterThanOrEqual(3);
  for (const button of buttons) {
    expect(hasNoOldBlue(button)).toBe(true);
    expect(usesVariantC(button)).toBe(true);
    expect(guaranteedHeight(button)).toBeGreaterThanOrEqual(44);
  }
}

describe('REQ-126: New-look colours on buttons (Add team)', () => {
  it('AC-4: the Save button has no old blue background and a solid variant C fill; its name and height are unchanged', async () => {
    await openForm();
    const save = screen.getByRole('button', { name: 'Save', ...H });
    expect(hasNoOldBlue(save)).toBe(true);
    expect(hasSolidVariantC(save)).toBe(true);
    expect(guaranteedHeight(save)).toBeGreaterThanOrEqual(44);
    expect(screen.getByText('Save', H)).toBeTruthy();
  });

  it('AC-4: every button of the Add team form (date and time fields, external player "Add") has no old blue and a variant C colour', async () => {
    await openForm();
    expectAllButtonsNewLook();
    expect(screen.getByRole('button', { name: /^Start time/, ...H })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Add$/, ...H })).toBeTruthy();
  });

  it('AC-4: the opened date picker keeps a "Done" button that has no old blue and a variant C colour', async () => {
    await openForm();
    await fireEvent.press(screen.getByRole('button', { name: /^Start time/, ...H }));
    expectAllButtonsNewLook();
  });

  it('AC-4: the member picker buttons (suggestion and "Remove") have no old blue background and a variant C colour', async () => {
    await openForm();
    await fireEvent.changeText(screen.getByLabelText('Members', H), 'Anna');
    await settle();
    const suggestion = screen.getByRole('button', { name: 'Anna', ...H });
    expect(hasNoOldBlue(suggestion)).toBe(true);
    expect(usesVariantC(suggestion)).toBe(true);
    expect(guaranteedHeight(suggestion)).toBeGreaterThanOrEqual(44);
    await fireEvent.press(suggestion);
    const remove = screen.getByRole('button', { name: 'Remove Anna', ...H });
    expect(hasNoOldBlue(remove)).toBe(true);
    expect(usesVariantC(remove)).toBe(true);
    expect(guaranteedHeight(remove)).toBeGreaterThanOrEqual(44);
    // The external player picker too: its "Add" and, once a player is added, "Remove Ivana".
    await fireEvent.changeText(screen.getByLabelText('Player name', H), 'Ivana');
    await fireEvent.changeText(screen.getByLabelText('Contact', H), 'ivana@example.com');
    await fireEvent.press(screen.getByRole('button', { name: /^Add$/, ...H }));
    expect(screen.getByRole('button', { name: 'Remove Ivana', ...H })).toBeTruthy();
    expectAllButtonsNewLook();
  });

  it('AC-6: a chosen season option uses a variant C colour and differs from the not chosen one by more than colour', async () => {
    await openForm();
    const summer = screen.getByRole('radio', { name: 'Summer', ...H });
    const winterLook = lookSignature(screen.getByRole('radio', { name: 'Winter', ...H }));
    const winterFill = fillOf(screen.getByRole('radio', { name: 'Winter', ...H }));
    await fireEvent.press(summer);
    const chosen = screen.getByRole('radio', { name: 'Summer', ...H });
    expect(chosen.props.accessibilityState?.checked).toBe(true);
    expect(hasNoOldBlue(chosen)).toBe(true);
    expect(hasSolidVariantC(chosen)).toBe(true);
    expect(lookSignature(chosen)).not.toBe(winterLook);
    expect(fillOf(chosen)).not.toBe(winterFill);
  });

  it('AC-6: a chosen weekday option uses a variant C colour and differs from the not chosen one by more than colour', async () => {
    await openForm();
    const tuesdayLook = lookSignature(screen.getByRole('radio', { name: 'Tuesday', ...H }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Monday', ...H }));
    const chosen = screen.getByRole('radio', { name: 'Monday', ...H });
    expect(chosen.props.accessibilityState?.checked).toBe(true);
    expect(hasNoOldBlue(chosen)).toBe(true);
    expect(hasSolidVariantC(chosen)).toBe(true);
    expect(lookSignature(chosen)).not.toBe(tuesdayLook);
  });

  it('AC-6: the chosen contact kind of an external player (E-mail by default, then WhatsApp) uses a variant C colour and differs by more than colour', async () => {
    await openForm();
    const email = screen.getByRole('radio', { name: 'E-mail', ...H });
    expect(email.props.accessibilityState?.checked).toBe(true);
    expect(hasNoOldBlue(email)).toBe(true);
    expect(hasSolidVariantC(email)).toBe(true);
    const whatsappLook = lookSignature(screen.getByRole('radio', { name: 'WhatsApp', ...H }));
    expect(lookSignature(email)).not.toBe(whatsappLook);
    await fireEvent.press(screen.getByRole('radio', { name: 'WhatsApp', ...H }));
    const whatsapp = screen.getByRole('radio', { name: 'WhatsApp', ...H });
    expect(whatsapp.props.accessibilityState?.checked).toBe(true);
    expect(hasNoOldBlue(whatsapp)).toBe(true);
    expect(hasSolidVariantC(whatsapp)).toBe(true);
  });

  it('AC-7: while the team is being saved, the disabled Save button has a muted colour that differs from the enabled one', async () => {
    await openForm();
    const enabled = fillOf(screen.getByRole('button', { name: 'Save', ...H }));
    expect(isHexNotOldBlue(enabled)).toBe(true);
    await fillValidForm();
    backend.rpc.mockImplementation((name: string, args: Record<string, unknown>) =>
      name === 'create_team' ? new Promise(() => undefined) : realRpc(name, args),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Save', ...H }));
    const disabled = screen.getByRole('button', { name: 'Save', ...H });
    expect(disabled.props.accessibilityState?.disabled ?? disabled.props['aria-disabled']).toBeTruthy();
    expect(isHexNotOldBlue(fillOf(disabled))).toBe(true);
    expect(fillOf(disabled)).not.toBe(enabled);
    expect(guaranteedHeight(disabled)).toBeGreaterThanOrEqual(44);
  });
});
