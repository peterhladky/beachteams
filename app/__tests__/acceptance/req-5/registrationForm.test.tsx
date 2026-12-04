import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { RegistrationForm } from '../../../src/components/RegistrationForm';

// Mock the Supabase client at the module boundary: no network.
const mockSignUp = jest.fn();
const mockRpc = jest.fn();
jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => ({ auth: { signUp: mockSignUp }, rpc: mockRpc }),
}));

const VALUES = {
  username: 'anna_b',
  email: 'anna@example.com',
  phone: '+421900123456',
  password: 'Sandy#Beach1',
  repeat: 'Sandy#Beach1',
};

const LABELS = {
  username: 'Username',
  email: 'E-mail',
  phone: 'Phone number',
  password: 'Password',
  repeat: 'Repeat password',
};

type Key = keyof typeof LABELS;
const KEYS = Object.keys(LABELS) as Key[];

async function fill(overrides: Partial<typeof VALUES> = {}, consent = true) {
  const values = { ...VALUES, ...overrides };
  for (const key of KEYS) {
    await fireEvent.changeText(screen.getByLabelText(LABELS[key]), values[key]);
  }
  if (consent) await fireEvent.press(screen.getByRole('checkbox'));
}

async function tapRegister() {
  await fireEvent.press(screen.getByRole('button', { name: 'Register' }));
}

function expectKept(overrides: Partial<typeof VALUES> = {}) {
  const values = { ...VALUES, ...overrides };
  for (const key of KEYS) {
    expect(screen.getByLabelText(LABELS[key])).toHaveDisplayValue(values[key]);
  }
}

beforeEach(async () => {
  mockSignUp.mockReset();
  mockRpc.mockReset();
  mockRpc.mockResolvedValue({ data: true, error: null });
  mockSignUp.mockResolvedValue({ data: { user: { identities: [{ id: 'x' }] } }, error: null });
  await render(<RegistrationForm />);
});

describe('REQ-5: Let a new member register an account', () => {
  it('AC-1: valid input creates the account with e-mail, password, username, phone and consent, and shows the confirmation message', async () => {
    await fill();
    await tapRegister();

    await waitFor(() => expect(mockSignUp).toHaveBeenCalledTimes(1));
    const arg = mockSignUp.mock.calls[0][0];
    expect(arg.email).toBe(VALUES.email);
    expect(arg.password).toBe(VALUES.password);
    expect(arg.options.data).toEqual({
      username: VALUES.username,
      phone: VALUES.phone,
      consent: true,
    });
    expect(await screen.findByText(/confirmation e-mail/i)).toBeOnTheScreen();
    expect(screen.getByText(/before (you )?(can )?log(ging)? in/i)).toBeOnTheScreen();
  });

  it('AC-1: the username availability is checked with the entered username', async () => {
    await fill();
    await tapRegister();
    await waitFor(() => expect(mockSignUp).toHaveBeenCalled());
    expect(mockRpc).toHaveBeenCalledWith('username_available', { name: VALUES.username });
  });

  it.each([
    ['shorter than 8 characters', 'Ab1#xyz', /8/],
    ['without a capital letter', 'sandy#beach1', /capital/i],
    ['without a small letter', 'SANDY#BEACH1', /small/i],
    ['without a number', 'Sandy#Beach', /number/i],
    ['without a special character', 'SandyBeach1', /special/i],
  ])('AC-2: a password %s shows the unmet rule and creates no account', async (_n, password, rule) => {
    await fill({ password, repeat: password });
    await tapRegister();
    expect(await screen.findByText(rule)).toBeOnTheScreen();
    expect(mockSignUp).not.toHaveBeenCalled();
  });

  it('AC-3: different passwords show "passwords do not match" and create no account', async () => {
    await fill({ repeat: 'Sandy#Beach2' });
    await tapRegister();
    expect(await screen.findByText(/passwords do not match/i)).toBeOnTheScreen();
    expect(mockSignUp).not.toHaveBeenCalled();
  });

  it('AC-4: without the consent box ticked a message says the data-protection text must be accepted and no account is created', async () => {
    await fill({}, false);
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    await tapRegister();
    expect(await screen.findByTestId('error-consent')).toHaveTextContent(/data-protection/i);
    expect(screen.getByTestId('error-consent')).toHaveTextContent(/accept/i);
    expect(mockSignUp).not.toHaveBeenCalled();
  });

  it('AC-4: the consent box is a checkbox that can be ticked and unticked', async () => {
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    await fireEvent.press(screen.getByRole('checkbox'));
    expect(screen.getByRole('checkbox')).toBeChecked();
    await fireEvent.press(screen.getByRole('checkbox'));
    expect(screen.getByRole('checkbox')).not.toBeChecked();
  });

  it('AC-5: a username that already exists asks for a different username, keeps the values and creates no account', async () => {
    mockRpc.mockResolvedValue({ data: false, error: null });
    await fill();
    await tapRegister();
    expect(await screen.findByText(/different username/i)).toBeOnTheScreen();
    expect(mockSignUp).not.toHaveBeenCalled();
    expectKept();
  });

  it('AC-6: an e-mail that is already registered asks for a different e-mail, keeps the values and creates no account', async () => {
    mockSignUp.mockResolvedValue({ data: { user: { identities: [] } }, error: null });
    await fill();
    await tapRegister();
    expect(await screen.findByText(/different e-mail/i)).toBeOnTheScreen();
    expectKept();
    expect(screen.queryByText(/confirmation e-mail was sent/i)).toBeNull();
  });

  it.each([
    ['username empty', { username: '' }, 'username'],
    ['username too short', { username: 'ab' }, 'username'],
    ['username too long', { username: 'a'.repeat(21) }, 'username'],
    ['e-mail empty', { email: '' }, 'email'],
    ['e-mail invalid', { email: 'not-an-email' }, 'email'],
    ['phone empty', { phone: '' }, 'phone'],
    ['phone too short', { phone: '123456' }, 'phone'],
    ['phone with letters', { phone: '90012abc45' }, 'phone'],
    ['password empty', { password: '', repeat: '' }, 'password'],
  ])('AC-7: %s shows a message next to that field and creates no account', async (_n, overrides, field) => {
    await fill(overrides);
    await tapRegister();
    expect(await screen.findByTestId(`error-${field}`)).toHaveTextContent(/./);
    expect(mockSignUp).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('AC-7: a phone number with spaces and dashes is accepted', async () => {
    await fill({ phone: '+421 900-123-456' });
    await tapRegister();
    await waitFor(() => expect(mockSignUp).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('error-phone')).toBeNull();
  });

  it('AC-8: a failing request (rejected) shows a short error and keeps all values for a retry', async () => {
    mockSignUp.mockRejectedValue(new Error('Network request failed'));
    await fill();
    await tapRegister();
    expect(await screen.findByTestId('form-message')).toBeOnTheScreen();
    expect(screen.queryByText(/confirmation e-mail was sent/i)).toBeNull();
    expectKept();
    expect(screen.getByRole('checkbox')).toBeChecked();
    expect(screen.getByRole('button', { name: 'Register' })).toBeEnabled();
  });

  it('AC-8: a server error returned by Supabase shows an error and keeps the values', async () => {
    mockSignUp.mockResolvedValue({
      data: { user: null },
      error: { message: 'Database error', status: 500 },
    });
    await fill();
    await tapRegister();
    expect(await screen.findByTestId('form-message')).toBeOnTheScreen();
    expectKept();
  });

  it('AC-8: the username check failing with a network error shows the error and keeps the values', async () => {
    mockRpc.mockRejectedValue(new Error('Network request failed'));
    await fill();
    await tapRegister();
    expect(await screen.findByTestId('form-message')).toBeOnTheScreen();
    expect(mockSignUp).not.toHaveBeenCalled();
    expectKept();
  });

  it('AC-8: the error message never contains the password', async () => {
    mockSignUp.mockRejectedValue(new Error('Network request failed'));
    await fill();
    await tapRegister();
    expect(await screen.findByTestId('form-message')).not.toHaveTextContent(VALUES.password);
  });

  it('AC-8: the Register button is disabled while a request is in progress and a second tap sends nothing', async () => {
    mockSignUp.mockReturnValue(new Promise(() => {}));
    await fill();
    await tapRegister();
    await waitFor(() => expect(screen.getByRole('button', { name: /regist/i })).toBeDisabled());
    await fireEvent.press(screen.getByRole('button', { name: /regist/i }));
    expect(mockSignUp).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledTimes(1);
  });

  it('AC-8: two quick taps on the same button send only one request', async () => {
    mockSignUp.mockReturnValue(new Promise(() => {}));
    await fill();
    const button = screen.getByRole('button', { name: 'Register' });
    await fireEvent.press(button);
    await fireEvent.press(button);
    await waitFor(() => expect(mockSignUp).toHaveBeenCalled());
    expect(mockSignUp).toHaveBeenCalledTimes(1);
  });

  it('Accessibility: every field has a label and the password fields hide their text', () => {
    for (const key of KEYS) {
      expect(screen.getByLabelText(LABELS[key])).toBeOnTheScreen();
    }
    expect(screen.getByLabelText(LABELS.password)).toHaveProp('secureTextEntry', true);
    expect(screen.getByLabelText(LABELS.repeat)).toHaveProp('secureTextEntry', true);
    expect(screen.getByRole('checkbox')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Register' })).toBeOnTheScreen();
  });

  it('Privacy: the consent text names the phone number', () => {
    expect(screen.getByTestId('consent-text')).toHaveTextContent(/phone number/i);
  });
});
