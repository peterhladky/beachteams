import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { RegistrationForm } from '../../src/components/RegistrationForm';
import { registerMember } from '../../src/services/registration';

jest.mock('../../src/services/registration', () => ({
  registerMember: jest.fn(async () => ({ ok: true })),
}));

jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

describe('RegistrationForm phone number', () => {
  it('sends the normalized phone number (no spaces or dashes) to sign-up', async () => {
    await render(<RegistrationForm />);

    await fireEvent.changeText(screen.getByLabelText('Username'), 'beachfan');
    await fireEvent.changeText(screen.getByLabelText('E-mail'), 'fan@example.com');
    await fireEvent.changeText(screen.getByLabelText('Phone number'), ' +421 905-123 456 ');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'Sunny#Day1');
    await fireEvent.changeText(screen.getByLabelText('Repeat password'), 'Sunny#Day1');
    await fireEvent.press(screen.getByRole('checkbox'));
    await fireEvent.press(screen.getByRole('button', { name: 'Register' }));

    await waitFor(() => expect(registerMember).toHaveBeenCalledTimes(1));
    expect(registerMember).toHaveBeenCalledWith(
      expect.objectContaining({ phone: '+421905123456' }),
    );
  });
});
