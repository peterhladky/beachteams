import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import { offers } from '../../helpers/offersMock';
import { ME, playTeam } from '../../helpers/playsMock';

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/offersMock').offers.client,
}));

const APP_DIR = './src/app';

// Only `Date` is faked, so "today" is fixed while promises and timers run as usual.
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

// Today is Monday 2026-06-15. The team plays every Monday, so 06-08 is past, 06-15 today, 06-22 future.
const PAST = '2026-06-08';
const TODAY = '2026-06-15';
const FUTURE = '2026-06-22';

const OWNER = 'user-owner';
const MEMBER = 'user-member';
const EXTERNAL = 'ext-1';

beforeEach(() => {
  offers.reset();
  jest.useFakeTimers({ now: new Date(`${TODAY}T12:00:00`), doNotFake: [...REAL_TIMERS_KEPT] });

  offers.plays.seed(playTeam({ id: 't1', member_ids: [ME, OWNER, MEMBER], place: 'Alpha', court: '3' }));
  offers.plays.state.names = {
    t1: [
      { name: 'Olivia Owner', is_owner: true, is_external: false },
      { name: 'Mia Member', is_owner: false, is_external: false },
      { name: 'Zoe Extern', is_owner: false, is_external: true },
    ],
  };
  offers.state.players = {
    t1: [
      { user_id: OWNER, external_id: null, name: 'Olivia Owner', is_owner: true, is_me: false, in_offer: false },
      { user_id: ME, external_id: null, name: 'Ivan Myself', is_owner: false, is_me: true, in_offer: false },
      { user_id: MEMBER, external_id: null, name: 'Mia Member', is_owner: false, is_me: false, in_offer: false },
      { user_id: null, external_id: EXTERNAL, name: 'Zoe Extern', is_owner: false, is_me: false, in_offer: false },
    ],
  };
  // team players are registered users too: the fake must not offer them as recipients
  offers.state.users = [
    { id: OWNER, username: 'Olivia Owner' },
    { id: ME, username: 'Ivan Myself' },
    { id: MEMBER, username: 'Mia Member' },
    { id: 'u-cand-1', username: 'Carla Candidate', email: 'carla@example.com' },
    { id: 'u-cand-2', username: 'Dario Dunes', email: 'dario@example.com' },
    { id: 'u-cand-3', username: 'Edda Eastside', email: 'edda@example.com' },
  ];
});

afterEach(() => {
  jest.useRealTimers();
});

const cell = (date: string) => screen.getByTestId(`day-${date}`, H);

async function openPopup(date: string) {
  await renderRouter(APP_DIR, { initialUrl: '/' });
  await screen.findByRole('button', { name: 'Previous month', ...H });
  const play = await within(await screen.findByTestId(`day-${date}`, H)).findByRole('button', { name: /Alpha/, ...H });
  await fireEvent.press(play);
  await screen.findByText('Mia Member', H); // names of the pop-up are loaded
}

async function openForm(date: string = TODAY) {
  await openPopup(date);
  await fireEvent.press(await screen.findByRole('button', { name: 'Call for replacement', ...H }));
  await screen.findByRole('button', { name: 'Save offer', ...H });
}

const box = (name: RegExp) => screen.getByRole('checkbox', { name, ...H });
const save = () => fireEvent.press(screen.getByRole('button', { name: 'Save offer', ...H }));
const chargeField = () => screen.getByLabelText(/charge/i, H);

describe('REQ-80: Create and save a replacement offer from a play pop-up', () => {
  // ---------------------------------------------------------------- AC-1
  it('AC-1: the pop-up of a play today has a button named Call for replacement', async () => {
    await openPopup(TODAY);
    expect(screen.getByRole('button', { name: 'Call for replacement', ...H })).toBeTruthy();
    // the older pop-up content stays
    expect(screen.getByRole('button', { name: 'Close', ...H })).toBeTruthy();
  });

  it('AC-1: the pop-up of a play in the future has the button', async () => {
    await openPopup(FUTURE);
    expect(screen.getByRole('button', { name: 'Call for replacement', ...H })).toBeTruthy();
  });

  it('AC-1: the pop-up of a play on a past day has no such button', async () => {
    await openPopup(PAST);
    expect(screen.getByRole('button', { name: 'Close', ...H })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Call for replacement', ...H })).toBeNull();

    // the same screen does show the button for today's play (the absence above is not just a missing feature)
    await fireEvent.press(screen.getByRole('button', { name: 'Close', ...H }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Close', ...H })).toBeNull());
    await fireEvent.press(within(cell(TODAY)).getByRole('button', { name: /Alpha/, ...H }));
    expect(await screen.findByRole('button', { name: 'Call for replacement', ...H })).toBeTruthy();
  });

  // ---------------------------------------------------------------- AC-2
  it('AC-2: the offer form lists every player of the team by name and each can be selected', async () => {
    await openForm();
    expect(offers.rpc).toHaveBeenCalledWith('replacement_offer_players', { p_team: 't1', p_play_date: TODAY });
    for (const name of [/Olivia Owner/, /Ivan Myself/, /Mia Member/, /Zoe Extern/]) {
      expect(box(name)).not.toBeChecked();
    }
    await fireEvent.press(box(/Mia Member/));
    await fireEvent.press(box(/Zoe Extern/));
    expect(box(/Mia Member/)).toBeChecked();
    expect(box(/Zoe Extern/)).toBeChecked();
    expect(box(/Olivia Owner/)).not.toBeChecked();
    // selection can be undone
    await fireEvent.press(box(/Mia Member/));
    expect(box(/Mia Member/)).not.toBeChecked();
  });

  it('AC-2: pressing Save offer with no player selected shows a friendly message and saves nothing', async () => {
    await openForm();
    await save();
    const alert = await screen.findByRole('alert', H);
    expect(within(alert).getByText(/select at least one player/i, H)).toBeTruthy();
    expect(offers.saves()).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Save offer', ...H })).toBeTruthy();
  });

  // ---------------------------------------------------------------- AC-3
  it.each([
    ['empty', '', null],
    ['0', '0', null],
    ['0.00', '0.00', null],
    ['7', '7', 7],
    ['12.5', '12.5', 12.5],
    ['12,50 (comma)', '12,50', 12.5],
    ['100', '100', 100],
    ['100.00', '100.00', 100],
  ])('AC-3: a charge of %s is accepted and saved as %p', async (_label, text, expected) => {
    await openForm();
    await fireEvent.press(box(/Mia Member/));
    await fireEvent.changeText(chargeField(), text);
    await save();
    await waitFor(() => expect(offers.saves()).toHaveLength(1));
    expect(offers.saves()[0].charge).toBe(expected);
  });

  it.each([
    ['negative', '-1'],
    ['negative with decimals', '-0.5'],
    ['above 100', '100.01'],
    ['far above 100', '250'],
    ['3 decimals', '1.234'],
    ['3 decimals (comma)', '5,125'],
    ['not a number', 'abc'],
    ['number with text', '12abc'],
  ])('AC-3: a charge that is %s (%s) shows a friendly message and saves nothing', async (_label, text) => {
    await openForm();
    await fireEvent.press(box(/Mia Member/));
    await fireEvent.changeText(chargeField(), text);
    await save();
    const alert = await screen.findByRole('alert', H);
    expect(within(alert).getByText(/0.*100/, H)).toBeTruthy();
    expect(offers.saves()).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Save offer', ...H })).toBeTruthy();
    expect(box(/Mia Member/)).toBeChecked();
  });

  it('AC-3: after fixing an invalid charge the offer can be saved', async () => {
    await openForm();
    await fireEvent.press(box(/Mia Member/));
    await fireEvent.changeText(chargeField(), '101');
    await save();
    await screen.findByRole('alert', H);
    expect(offers.saves()).toHaveLength(0);
    await fireEvent.changeText(chargeField(), '10');
    await save();
    await waitFor(() => expect(offers.saves()).toHaveLength(1));
    expect(offers.saves()[0].charge).toBe(10);
  });

  // ---------------------------------------------------------------- AC-4
  it('AC-4: potential replacements are registered users by name only, without any team player', async () => {
    await openForm();
    expect(offers.rpc).toHaveBeenCalledWith('replacement_candidates', { p_team: 't1' });
    for (const name of [/Carla Candidate/, /Dario Dunes/, /Edda Eastside/]) {
      expect(box(name)).not.toBeChecked();
    }
    // no contact data on screen
    expect(screen.queryByText(/@/, H)).toBeNull();
    expect(screen.queryByText(/example\.com/i, H)).toBeNull();
    // every player of the team is listed once (as a player), never as a possible replacement
    for (const name of [/Olivia Owner/, /Ivan Myself/, /Mia Member/, /Zoe Extern/]) {
      expect(screen.getAllByRole('checkbox', { name, ...H })).toHaveLength(1);
    }
  });

  it('AC-4: zero, one or several potential replacements can be selected', async () => {
    await openForm();
    await fireEvent.press(box(/Carla Candidate/));
    expect(box(/Carla Candidate/)).toBeChecked();
    await fireEvent.press(box(/Edda Eastside/));
    expect(box(/Carla Candidate/)).toBeChecked();
    expect(box(/Edda Eastside/)).toBeChecked();
    expect(box(/Dario Dunes/)).not.toBeChecked();
    await fireEvent.press(box(/Carla Candidate/));
    await fireEvent.press(box(/Edda Eastside/));
    expect(box(/Carla Candidate/)).not.toBeChecked();
    expect(box(/Edda Eastside/)).not.toBeChecked();
  });

  it('AC-4: selecting people to contact is not needed to save', async () => {
    await openForm();
    await fireEvent.press(box(/Mia Member/));
    await save();
    await waitFor(() => expect(offers.saves()).toHaveLength(1));
    expect(offers.saves()[0].recipientIds).toEqual([]);
  });

  // ---------------------------------------------------------------- AC-5
  it('AC-5: a valid form saves one offer with the team, date, players, charge and recipients', async () => {
    await openForm(FUTURE);
    await fireEvent.press(box(/Ivan Myself/));
    await fireEvent.press(box(/Mia Member/));
    await fireEvent.press(box(/Zoe Extern/));
    await fireEvent.changeText(chargeField(), '12,5');
    await fireEvent.press(box(/Dario Dunes/));
    await fireEvent.press(box(/Carla Candidate/));
    await save();
    await waitFor(() => expect(offers.saves()).toHaveLength(1));
    expect(offers.saves()[0]).toEqual({
      team: 't1',
      date: FUTURE,
      userIds: [ME, MEMBER].sort(),
      externalIds: [EXTERNAL],
      charge: 12.5,
      recipientIds: ['u-cand-1', 'u-cand-2'],
    });
  });

  it('AC-5: no charge and nobody to contact are saved as no charge and no recipients (meant for every player)', async () => {
    await openForm();
    await fireEvent.press(box(/Olivia Owner/));
    await save();
    await waitFor(() => expect(offers.saves()).toHaveLength(1));
    expect(offers.saves()[0]).toEqual({
      team: 't1',
      date: TODAY,
      userIds: [OWNER],
      externalIds: [],
      charge: null,
      recipientIds: [],
    });
  });

  it('AC-5: after saving I see a confirmation, the form closes and I am back at the play pop-up', async () => {
    await openForm();
    await fireEvent.press(box(/Mia Member/));
    await save();
    expect(await screen.findByText(/offer saved/i, H)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save offer', ...H })).toBeNull();
    expect(screen.queryByRole('checkbox', H)).toBeNull();
    expect(screen.getByRole('button', { name: 'Call for replacement', ...H })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Close', ...H })).toBeTruthy();
    expect(offers.saves()).toHaveLength(1);
  });

  it('AC-5: pressing Save offer twice quickly saves only one offer', async () => {
    await openForm();
    await fireEvent.press(box(/Mia Member/));
    const button = screen.getByRole('button', { name: 'Save offer', ...H });
    await fireEvent.press(button);
    await fireEvent.press(button);
    await screen.findByText(/offer saved/i, H);
    expect(offers.saves()).toHaveLength(1);
  });

  // ---------------------------------------------------------------- AC-6
  it('AC-6: a player already in an open offer cannot be selected and is marked; others still can', async () => {
    offers.state.players.t1[2] = { ...offers.state.players.t1[2], in_offer: true }; // Mia Member
    await openForm();
    expect(box(/Mia Member/)).toBeDisabled();
    expect(box(/Olivia Owner/)).not.toBeDisabled();
    expect(box(/Ivan Myself/)).not.toBeDisabled();
    expect(box(/Zoe Extern/)).not.toBeDisabled();
    // marked with text (not colour alone), and only that player
    expect(screen.getAllByText(/already in an offer/i, H)).toHaveLength(1);

    await fireEvent.press(box(/Mia Member/));
    expect(box(/Mia Member/)).not.toBeChecked();

    await fireEvent.press(box(/Zoe Extern/));
    expect(box(/Zoe Extern/)).toBeChecked();
    await save();
    await waitFor(() => expect(offers.saves()).toHaveLength(1));
    expect(offers.saves()[0].userIds).toEqual([]);
    expect(offers.saves()[0].externalIds).toEqual([EXTERNAL]);
  });

  it('AC-6: an external player already in an offer is blocked too, and with only blocked players nothing can be saved', async () => {
    offers.state.players.t1 = offers.state.players.t1.map((p) => ({ ...p, in_offer: p.external_id === EXTERNAL }));
    await openForm();
    expect(box(/Zoe Extern/)).toBeDisabled();
    await fireEvent.press(box(/Zoe Extern/));
    await save();
    await screen.findByRole('alert', H);
    expect(offers.saves()).toHaveLength(0);
  });

  it('AC-6: when no player is in an offer nobody is marked', async () => {
    await openForm();
    expect(screen.queryByText(/already in an offer/i, H)).toBeNull();
  });

  // ---------------------------------------------------------------- AC-7
  it.each([
    ['no network', 'reject' as const],
    ['a server error', 'error' as const],
  ])('AC-7: when the form data cannot be loaded (%s) I see a friendly message without server details and can close', async (_l, kind) => {
    offers.state.loadFails = kind;
    await openPopup(TODAY);
    await fireEvent.press(screen.getByRole('button', { name: 'Call for replacement', ...H }));
    const alert = await screen.findByRole('alert', H);
    expect(alert).toBeTruthy();
    expect(screen.queryByText(/secret-detail|network request failed|XX000/i, H)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save offer', ...H })).toBeNull();
    expect(screen.getByRole('button', { name: 'Try again', ...H })).toBeTruthy();
    expect(offers.saves()).toHaveLength(0);

    await fireEvent.press(screen.getByRole('button', { name: 'Cancel', ...H }));
    await waitFor(() => expect(screen.queryByRole('alert', H)).toBeNull());
    expect(screen.getByRole('button', { name: 'Call for replacement', ...H })).toBeTruthy();
  });

  it('AC-7: after a failed load, Try again loads the form', async () => {
    offers.state.loadFails = 'reject';
    await openPopup(TODAY);
    await fireEvent.press(screen.getByRole('button', { name: 'Call for replacement', ...H }));
    await screen.findByRole('alert', H);
    offers.state.loadFails = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Try again', ...H }));
    expect(await screen.findByRole('button', { name: 'Save offer', ...H })).toBeTruthy();
    expect(box(/Mia Member/)).toBeTruthy();
  });

  it.each([
    ['no network', 'reject' as const],
    ['a server error', 'error' as const],
    ['a duplicate player', 'duplicate' as const],
  ])('AC-7: when saving fails (%s) I see a friendly message without server details and my entries stay', async (_l, kind) => {
    offers.state.saveFails = kind;
    await openForm();
    await fireEvent.press(box(/Mia Member/));
    await fireEvent.changeText(chargeField(), '15');
    await fireEvent.press(box(/Carla Candidate/));
    await save();

    await screen.findByRole('alert', H);
    expect(screen.queryByText(/secret-detail|network request failed|23505|XX000|unique constraint/i, H)).toBeNull();
    expect(screen.queryByText(/offer saved/i, H)).toBeNull();
    // still in the form with the same entries
    expect(screen.getByRole('button', { name: 'Save offer', ...H })).toBeTruthy();
    expect(box(/Mia Member/)).toBeChecked();
    expect(box(/Carla Candidate/)).toBeChecked();
    expect(chargeField().props.value).toBe('15');
  });

  it('AC-7: after a failed save I can try again and it is saved', async () => {
    offers.state.saveFails = 'reject';
    await openForm();
    await fireEvent.press(box(/Mia Member/));
    await save();
    await screen.findByRole('alert', H);
    offers.state.saveFails = false;
    await save();
    expect(await screen.findByText(/offer saved/i, H)).toBeTruthy();
    expect(offers.saves()).toHaveLength(2);
    expect(offers.saves()[1].userIds).toEqual([MEMBER]);
  });

  it('AC-7: after a failed save I can close the form without saving', async () => {
    offers.state.saveFails = 'error';
    await openForm();
    await fireEvent.press(box(/Mia Member/));
    await save();
    await screen.findByRole('alert', H);
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel', ...H }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save offer', ...H })).toBeNull());
    expect(screen.getByRole('button', { name: 'Call for replacement', ...H })).toBeTruthy();
    expect(screen.queryByText(/offer saved/i, H)).toBeNull();
  });

  // ---------------------------------------------------------------- AC-8
  it('AC-8: closing the form without saving saves nothing and returns to the play pop-up', async () => {
    await openForm();
    await fireEvent.press(box(/Mia Member/));
    await fireEvent.changeText(chargeField(), '20');
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel', ...H }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save offer', ...H })).toBeNull());
    expect(offers.saves()).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Call for replacement', ...H })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Close', ...H })).toBeTruthy();
    expect(screen.getByText('Mia Member', H)).toBeTruthy(); // the pop-up lists the players again
    expect(screen.queryByText(/offer saved/i, H)).toBeNull();
  });

  it('AC-8: a form opened again after closing starts empty', async () => {
    await openForm();
    await fireEvent.press(box(/Mia Member/));
    await fireEvent.changeText(chargeField(), '20');
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel', ...H }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Call for replacement', ...H }));
    await screen.findByRole('button', { name: 'Save offer', ...H });
    expect(box(/Mia Member/)).not.toBeChecked();
    expect(String(chargeField().props.value ?? '')).toBe('');
  });

  it('AC-8: the form reads and writes only through the database functions', async () => {
    await openForm();
    await fireEvent.press(box(/Mia Member/));
    await save();
    await screen.findByText(/offer saved/i, H);
    // REQ-45: only the member's own language read (profile_private) is allowed.
    expect(offers.from.mock.calls.filter(([table]) => table !== 'profile_private')).toHaveLength(0);
  });
});
