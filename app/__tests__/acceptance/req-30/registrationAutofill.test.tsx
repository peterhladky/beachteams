import { fireEvent, render, screen } from '@testing-library/react-native';

import { RegistrationForm } from '../../../src/components/RegistrationForm';

// Mock the Supabase client at the module boundary: no network.
const mockSignUp = jest.fn();
const mockRpc = jest.fn();
jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => ({ auth: { signUp: mockSignUp }, rpc: mockRpc }),
}));

beforeEach(() => {
  mockSignUp.mockReset();
  mockRpc.mockReset();
  mockRpc.mockResolvedValue({ data: true, error: null });
  mockSignUp.mockResolvedValue({ data: { user: { identities: [{ id: '1' }] } }, error: null });
});

describe("REQ-30: Let the phone's password manager fill e-mail and password (registration)", () => {
  it('AC-1: the registration e-mail field declares an e-mail autofill hint', async () => {
    await render(<RegistrationForm />);
    const field = screen.getByLabelText('E-mail');
    expect(field.props.autoComplete).toBe('email');
    expect(field.props.textContentType).toBe('emailAddress');
  });

  it('AC-2: the registration password field declares a new-password autofill hint', async () => {
    await render(<RegistrationForm />);
    const field = screen.getByLabelText('Password');
    expect(field.props.autoComplete).toBe('new-password');
    expect(field.props.textContentType).toBe('newPassword');
    expect(field.props.secureTextEntry).toBe(true);
  });

  it('AC-3: the registration repeat-password field declares a new-password autofill hint', async () => {
    await render(<RegistrationForm />);
    const field = screen.getByLabelText('Repeat password');
    expect(field.props.autoComplete).toBe('new-password');
    expect(field.props.textContentType).toBe('newPassword');
    expect(field.props.secureTextEntry).toBe(true);
  });

  it('AC-6: after the password manager fills e-mail, password and repeat password, no registration request is made until "Register" is tapped', async () => {
    await render(<RegistrationForm />);
    await fireEvent.changeText(screen.getByLabelText('Username'), 'anna_b');
    await fireEvent.changeText(screen.getByLabelText('E-mail'), 'anna@example.com');
    await fireEvent.changeText(screen.getByLabelText('Phone number'), '+421900123456');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'Sandy#Beach1');
    await fireEvent.changeText(screen.getByLabelText('Repeat password'), 'Sandy#Beach1');
    await fireEvent.press(screen.getByRole('checkbox'));

    expect(screen.getByLabelText('E-mail').props.value).toBe('anna@example.com');
    expect(screen.getByLabelText('Password').props.value).toBe('Sandy#Beach1');
    expect(screen.getByLabelText('Repeat password').props.value).toBe('Sandy#Beach1');
    expect(mockRpc).not.toHaveBeenCalled();
    expect(mockSignUp).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Register' }));
    expect(await screen.findByText('Almost done')).toBeTruthy();
    expect(mockSignUp).toHaveBeenCalledTimes(1);
  });
});
