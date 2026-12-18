import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import { agendaDay, H, setToday, tab } from '../../helpers/agendaHelpers';
import { offers } from '../../helpers/offersMock';
import { ME, playTeam, SOMEONE_ELSE } from '../../helpers/playsMock';

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/offersMock').offers.client,
}));

const APP_DIR = './src/app';

// Today is Monday 2026-06-15.
const PAST = '2026-06-08';
const TODAY = '2026-06-15';
const FUTURE = '2026-06-16';

const OWNER = 'user-owner';
const MEMBER = 'user-member';

const realRpc = offers.rpc.getMockImplementation()! as (
  name: string,
  args: Record<string, unknown>,
) => Promise<unknown>;

beforeEach(() => {
  offers.reset();
  offers.rpc.mockImplementation(realRpc as never);
  setToday(TODAY);
  offers.state.players = {
    t1: [
      { user_id: OWNER, external_id: null, name: 'Olivia Owner', is_owner: true, is_me: false, in_offer: false },
      { user_id: ME, external_id: null, name: 'Ivan Myself', is_owner: false, is_me: true, in_offer: false },
      { user_id: MEMBER, external_id: null, name: 'Mia Member', is_owner: false, is_me: false, in_offer: false },
    ],
  };
  offers.state.users = [
    { id: OWNER, username: 'Olivia Owner' },
    { id: ME, username: 'Ivan Myself' },
    { id: MEMBER, username: 'Mia Member' },
  ];
});

afterEach(() => {
  jest.useRealTimers();
});

const seed = (...teams: ReturnType<typeof playTeam>[]) => offers.plays.seed(...teams);

/** Opens the Day tab; with `start` a day is first selected on the Month tab. */
async function openAgenda(start?: string) {
  await renderRouter(APP_DIR, { initialUrl: '/' });
  await screen.findByRole('tab', { name: 'Month', ...H });
  if (start) {
    await fireEvent.press(await screen.findByTestId(`day-select-${start}`, H));
    await screen.findByTestId('day-section', H);
  }
  await fireEvent.press(tab('Day'));
  await screen.findByTestId('agenda-list', H);
}

const plusButtons = (date: string) => agendaDay(date).queryAllByRole('button', { name: 'Call for replacement', ...H });
const playRows = (date: string) => agendaDay(date).queryAllByTestId(/^day-play-/, H);

describe('REQ-132: "+" button to call for a replacement in the agenda', () => {
  it('AC-8: a play today has a small "+" button named "Call for replacement"', async () => {
    seed(playTeam({ id: 't1', place: 'Alpha' }));
    await openAgenda();
    await waitFor(() => expect(playRows(TODAY)).toHaveLength(1));
    expect(plusButtons(TODAY)).toHaveLength(1);
    expect(within(plusButtons(TODAY)[0]).getByText('+', H)).toBeTruthy();
  });

  it('AC-8: a play on a later day has the "+" button too', async () => {
    seed(playTeam({ id: 't1', place: 'Alpha', weekday: 2 }));
    await openAgenda();
    await waitFor(() => expect(playRows(FUTURE)).toHaveLength(1));
    expect(plusButtons(FUTURE)).toHaveLength(1);
  });

  it('AC-8: the "+" is a separate button next to the play row, not inside it; there is no other "Call for replacement" button', async () => {
    seed(
      playTeam({ id: 't1', place: 'Alpha' }),
      playTeam({ id: 't2', place: 'Bravo', start_time: '20:00:00', end_time: '21:00:00' }),
    );
    await openAgenda();
    await waitFor(() => expect(playRows(TODAY)).toHaveLength(2));
    expect(plusButtons(TODAY)).toHaveLength(2); // one per play
    for (const r of playRows(TODAY)) {
      expect(within(r).queryAllByRole('button', { name: 'Call for replacement', ...H })).toHaveLength(0);
    }
    expect(screen.queryByText('Call for replacement', H)).toBeNull(); // no big text button
  });

  it('AC-8: a play on a past day has no "+" button', async () => {
    seed(playTeam({ id: 't1', place: 'Alpha' }));
    await openAgenda(PAST);
    await waitFor(() => expect(playRows(PAST)).toHaveLength(1));
    expect(plusButtons(PAST)).toHaveLength(0);
  });

  it('AC-8: a play where I am only the replacement player has no "+" button, while my own play on that day has one', async () => {
    seed(
      playTeam({ id: 't1', place: 'Alpha' }),
      playTeam({ id: 't2', place: 'Bravo', member_ids: [SOMEONE_ELSE], start_time: '20:00:00', end_time: '21:00:00' }),
    );
    offers.plays.state.holding = [`t2|${TODAY}`];
    await openAgenda();
    await waitFor(() => expect(playRows(TODAY)).toHaveLength(2));
    expect(plusButtons(TODAY)).toHaveLength(1);
    expect(within(screen.getByTestId('day-play-t2', H)).queryByText('+', H)).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Call for replacement', ...H })).toHaveLength(1);
  });

  it('AC-8: tapping "+" opens the replacement offer form of that play', async () => {
    seed(
      playTeam({ id: 't1', place: 'Alpha' }),
      playTeam({ id: 't2', place: 'Bravo', start_time: '20:00:00', end_time: '21:00:00' }),
    );
    offers.state.players.t2 = [
      { user_id: ME, external_id: null, name: 'Ivan Myself', is_owner: false, is_me: true, in_offer: false },
      { user_id: 'user-b', external_id: null, name: 'Bruno Bravo', is_owner: true, is_me: false, in_offer: false },
    ];
    await openAgenda();
    await waitFor(() => expect(plusButtons(TODAY)).toHaveLength(2));
    // rows are ordered by start time: t1 first, t2 second
    await fireEvent.press(plusButtons(TODAY)[1]);
    expect(await screen.findByRole('button', { name: 'Save offer', ...H })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Replacement offer', ...H })).toBeTruthy();
    expect(offers.rpc).toHaveBeenCalledWith('replacement_offer_players', { p_team: 't2', p_play_date: TODAY });
    expect(screen.getByRole('checkbox', { name: /Bruno Bravo/, ...H })).toBeTruthy();
  });

  it('AC-8: tapping "+" does not expand the play row', async () => {
    seed(playTeam({ id: 't1', place: 'Alpha' }));
    await openAgenda();
    await waitFor(() => expect(plusButtons(TODAY)).toHaveLength(1));
    await fireEvent.press(plusButtons(TODAY)[0]);
    await screen.findByRole('button', { name: 'Save offer', ...H });
    expect(agendaDay(TODAY).getByTestId('day-play-t1', H).props.accessibilityState?.expanded).toBe(false);
  });

  it('AC-8: save works as in the Month tab: select players, Save offer, and a confirmation is shown', async () => {
    seed(playTeam({ id: 't1', place: 'Alpha' }));
    await openAgenda();
    await waitFor(() => expect(plusButtons(TODAY)).toHaveLength(1));
    await fireEvent.press(plusButtons(TODAY)[0]);
    await screen.findByRole('button', { name: 'Save offer', ...H });
    await fireEvent.press(screen.getByRole('checkbox', { name: /Mia Member/, ...H }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save offer', ...H }));
    expect(await screen.findByText('Offer saved.', H)).toBeTruthy();
    expect(offers.saves()).toHaveLength(1);
    expect(offers.saves()[0]).toEqual(expect.objectContaining({ team: 't1', date: TODAY, userIds: [MEMBER] }));
    expect(screen.queryByRole('button', { name: 'Save offer', ...H })).toBeNull();
    expect(screen.getByTestId('agenda-list', H)).toBeTruthy(); // still in the agenda
  });

  it('AC-8: cancel works as in the Month tab: the form shows its message when nobody is selected, and Cancel closes it without saving', async () => {
    seed(playTeam({ id: 't1', place: 'Alpha' }));
    await openAgenda();
    await waitFor(() => expect(plusButtons(TODAY)).toHaveLength(1));
    await fireEvent.press(plusButtons(TODAY)[0]);
    await screen.findByRole('button', { name: 'Save offer', ...H });
    await fireEvent.press(screen.getByRole('button', { name: 'Save offer', ...H }));
    const alert = await screen.findByRole('alert', H);
    expect(within(alert).getByText(/select at least one player/i, H)).toBeTruthy();
    expect(offers.saves()).toHaveLength(0);

    await fireEvent.press(screen.getByRole('button', { name: 'Cancel', ...H }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save offer', ...H })).toBeNull());
    expect(offers.saves()).toHaveLength(0);
    expect(screen.getByTestId('agenda-list', H)).toBeTruthy();
  });
});
