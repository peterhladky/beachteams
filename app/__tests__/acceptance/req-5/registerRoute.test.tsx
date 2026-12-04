import { renderRouter, screen } from 'expo-router/testing-library';

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => ({ auth: { signUp: jest.fn() }, rpc: jest.fn() }),
}));

describe('REQ-5: register route', () => {
  it('AC-1: the path /register shows the registration screen', async () => {
    await renderRouter('./src/app', { initialUrl: '/register' });
    expect(screen.getByRole('button', { name: 'Register', hidden: true })).toBeTruthy();
    expect(screen.getByLabelText('Username', { hidden: true })).toBeTruthy();
  });
});
