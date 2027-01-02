import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { offers } from '../../helpers/offersMock';
import { ME, playTeam } from '../../helpers/playsMock';

const mockInvoke = jest.fn();
jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => ({ ...require('../../helpers/offersMock').offers.client, functions: { invoke: mockInvoke } }),
}));

const APP_DIR = './src/app';
const REAL_TIMERS_KEPT = [
  'hrtime',
  'nextTick',
  'performance',
  'queueMicrotask',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'requestIdleCallback',
  'cancelIdleCallback',
  'setImmediate',
  'clearImmediate',
  'setInterval',
  'clearInterval',
  'setTimeout',
  'clearTimeout',
] as const;
const H = { hidden: true } as const;
const TODAY = '2026-06-15';

beforeEach(() => {
  offers.reset();
  mockInvoke.mockReset();
  jest.useFakeTimers({ now: new Date(`${TODAY}T12:00:00`), doNotFake: [...REAL_TIMERS_KEPT] });
  offers.plays.seed(playTeam({ id: 't1', member_ids: [ME, 'user-owner', 'user-member'], place: 'Alpha', court: '3' }));
  offers.plays.state.names = {
    t1: [
      { name: 'Olivia Owner', is_owner: true, is_external: false },
      { name: 'Mia Member', is_owner: false, is_external: false },
    ],
  };
  offers.state.players = {
    t1: [
      { user_id: 'user-owner', external_id: null, name: 'Olivia Owner', is_owner: true, is_me: false, in_offer: false },
      { user_id: ME, external_id: null, name: 'Ivan Myself', is_owner: false, is_me: true, in_offer: false },
      { user_id: 'user-member', external_id: null, name: 'Mia Member', is_owner: false, is_me: false, in_offer: false },
    ],
  };
  offers.state.users = [{ id: 'u-cand-1', username: 'Carla Candidate' }];
});

afterEach(() => {
  jest.useRealTimers();
});

async function openFormAndPickPlayer() {
  await renderRouter(APP_DIR, { initialUrl: '/' });
  await screen.findByRole('button', { name: 'Previous month', ...H });
  await fireEvent.press(await screen.findByTestId(`day-select-${TODAY}`, H));
  await screen.findByText('Mia Member', H);
  await fireEvent.press(await screen.findByRole('button', { name: 'Call for replacement', ...H }));
  await screen.findByRole('button', { name: 'Save offer', ...H });
  await fireEvent.press(screen.getByRole('checkbox', { name: /Mia Member/, ...H }));
}

describe('REQ-149: notify contacted players of a new replacement request', () => {
  it('AC-1: saving the form asks the server to notify, using the id of the saved offer', async () => {
    mockInvoke.mockResolvedValue({ data: null, error: null });
    await openFormAndPickPlayer();
    await fireEvent.press(screen.getByRole('button', { name: 'Save offer', ...H }));
    expect(await screen.findByText(/Offer saved/i, H)).toBeTruthy();
    await waitFor(() => expect(mockInvoke).toHaveBeenCalledWith('notify-offer', { body: { offerId: 'offer-1' } }));
    expect(mockInvoke).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['rejects', () => mockInvoke.mockRejectedValue(new TypeError('Network request failed'))],
    ['throws', () => mockInvoke.mockImplementation(() => { throw new Error('boom'); })],
    ['answers with an error', () => mockInvoke.mockResolvedValue({ data: null, error: { message: 'push-secret-detail' } })],
  ])('AC-7: the notification call %s: the creator still sees "Offer saved." and no error', async (_name, arrange) => {
    arrange();
    await openFormAndPickPlayer();
    await fireEvent.press(screen.getByRole('button', { name: 'Save offer', ...H }));
    expect(await screen.findByText(/Offer saved/i, H)).toBeTruthy();
    await waitFor(() => expect(mockInvoke).toHaveBeenCalledTimes(1));
    expect(screen.queryAllByRole('alert', H).map((n) => n.props.children)).toEqual(['Offer saved.']);
    expect(screen.queryByText(/push-secret-detail|notification|push/i, H)).toBeNull();
    expect(offers.saves()).toHaveLength(1);
  });
});
