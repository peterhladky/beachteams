import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import { agendaDay, H, setToday } from '../../helpers/agendaHelpers';
import { offers } from '../../helpers/offersMock';
import { ME, playTeam, SOMEONE_ELSE } from '../../helpers/playsMock';

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/offersMock').offers.client,
}));

const APP_DIR = './src/app';

// Today is Monday 2026-06-15. The team plays every Monday: 06-08 is past, 06-15 today, 06-22 future.
const PAST = '2026-06-08';
const TODAY = '2026-06-15';
const FUTURE = '2026-06-22';

const plays = offers.plays;

beforeEach(() => {
  offers.reset();
  setToday(TODAY);
  plays.seed(playTeam({ id: 't1', member_ids: [ME, 'user-owner'], place: 'Alpha', court: '3' }));
  plays.state.names = {
    t1: [
      { name: 'Olivia Owner', is_owner: true, is_external: false },
      { name: 'Mia Member', is_owner: false, is_external: false },
    ],
  };
});

afterEach(() => {
  jest.useRealTimers();
});

/** Selects a day on the Month tab; its plays are listed with their details under the calendar. */
async function openDay(date: string) {
  await renderRouter(APP_DIR, { initialUrl: '/' });
  await screen.findByRole('button', { name: 'Previous month', ...H });
  await fireEvent.press(await screen.findByTestId(`day-select-${date}`, H));
  await screen.findByText('Mia Member', H); // team players are loaded
}

const cancelButtons = () => screen.queryAllByRole('button', { name: 'Cancel offer', ...H });
const offerButton = (offerId: string) => screen.queryByTestId(`cancel-offer-${offerId}`, H);
const modal = () => screen.getByTestId('cancel-offer-modal', H);
const modalNow = () => within(modal());
const confirmButton = () => modalNow().getByRole('button', { name: 'Cancel offer', ...H });
const keepButton = () => modalNow().getByRole('button', { name: 'Keep offer', ...H });
const noteField = () => modalNow().getByLabelText('Reason or apology (optional)', H);
const cancelCalls = () => offers.rpc.mock.calls.filter(([n]) => n === 'cancel_replacement_offer');
const listCalls = () => offers.rpc.mock.calls.filter(([n]) => n === 'play_cancellable_offers');

const offerRow = (id: string, names = 'Pat Payer') => ({ offer_id: id, player_names: names });

async function openModal(offerId = 'o1') {
  await fireEvent.press(offerButton(offerId)!);
  await screen.findByTestId('cancel-offer-modal', H);
}

describe('REQ-87: Cancel a replacement offer with an optional note', () => {
  it('AC-1: the creator or team owner sees a "Cancel offer" button for an offer of a play today or later', async () => {
    plays.state.cancellable[`t1|${FUTURE}`] = [offerRow('o1')];
    await openDay(FUTURE);
    await waitFor(() => expect(offerButton('o1')).toBeTruthy());
    expect(plays.rpc).toHaveBeenCalledWith('play_cancellable_offers', { p_team: 't1', p_play_date: FUTURE });
    expect(within(offerButton('o1')!).getByText('Cancel offer', H)).toBeTruthy();
    expect(offerButton('o1')!.props.accessibilityRole).toBe('button');
  });

  it('AC-1: a play of today also gets the button', async () => {
    plays.state.cancellable[`t1|${TODAY}`] = [offerRow('o1')];
    await openDay(TODAY);
    await waitFor(() => expect(offerButton('o1')).toBeTruthy());
  });

  it('AC-1: every offer that is not cancelled has its own button', async () => {
    plays.state.cancellable[`t1|${FUTURE}`] = [offerRow('o1', 'Pat Payer'), offerRow('o2', 'Quinn Quitter')];
    await openDay(FUTURE);
    await waitFor(() => expect(cancelButtons()).toHaveLength(2));
    expect(offerButton('o1')).toBeTruthy();
    expect(offerButton('o2')).toBeTruthy();
  });

  it('AC-1: nobody else gets the button (the server returns no offer to cancel)', async () => {
    await openDay(FUTURE);
    await waitFor(() => expect(listCalls()).toHaveLength(1));
    expect(cancelButtons()).toHaveLength(0);
    expect(screen.queryByText('Cancel offer', H)).toBeNull();
  });

  it('AC-1: a play on a past day has no button, even if offers were returned', async () => {
    plays.state.cancellable[`t1|${PAST}`] = [offerRow('o1')];
    plays.state.cancellable[`t1|${FUTURE}`] = [offerRow('o2')];
    await openDay(PAST);
    await waitFor(() => expect(screen.getByText('Mia Member', H)).toBeTruthy());
    expect(cancelButtons()).toHaveLength(0);
    expect(offerButton('o1')).toBeNull();

    // control: the same screen does show the button for a later day
    await fireEvent.press(await screen.findByTestId(`day-select-${FUTURE}`, H));
    await waitFor(() => expect(offerButton('o2')).toBeTruthy());
    expect(offerButton('o1')).toBeNull();
  });

  it('AC-1: a play where I am only the replacement player has no button', async () => {
    plays.seed(
      playTeam({ id: 't2', member_ids: [SOMEONE_ELSE], place: 'Bravo', start_time: '20:00:00', end_time: '21:00:00' }),
    );
    plays.state.names.t2 = [{ name: 'Tom Teammate', is_owner: false, is_external: false }];
    plays.state.holding = [`t2|${TODAY}`];
    plays.state.cancellable[`t1|${TODAY}`] = [offerRow('o1')];
    plays.state.cancellable[`t2|${TODAY}`] = [offerRow('o9')];
    await openDay(TODAY);
    await screen.findByText('Tom Teammate', H); // the replacement-only play is expanded too
    await waitFor(() => expect(offerButton('o1')).toBeTruthy()); // my own play has the button
    expect(offerButton('o9')).toBeNull();
    expect(cancelButtons()).toHaveLength(1);
  });

  it('AC-1: the button is also shown in an expanded play of the Day tab', async () => {
    plays.state.cancellable[`t1|${TODAY}`] = [offerRow('o1')];
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await screen.findByRole('tab', { name: 'Day', ...H });
    await fireEvent.press(screen.getByRole('tab', { name: 'Day', ...H }));
    await screen.findByTestId('agenda-list', H);
    // the agenda lists many days and the team plays every Monday: scope to today
    await waitFor(() => expect(agendaDay(TODAY).getByTestId('day-play-t1', H)).toBeTruthy());
    await fireEvent.press(agendaDay(TODAY).getByTestId('day-play-t1', H));
    await waitFor(() => expect(offerButton('o1')).toBeTruthy());
  });

  it('AC-1: a failing list of cancellable offers shows a friendly message, keeps the players and shows no server details', async () => {
    plays.state.cancellableFails = 'error';
    await openDay(FUTURE);
    await waitFor(() => expect(listCalls()).toHaveLength(1));
    expect(screen.getByText('Olivia Owner', H)).toBeTruthy();
    expect(cancelButtons()).toHaveLength(0);
    expect(screen.queryByText(/secret-detail|XX000|internal/i, H)).toBeNull();
  });

  it('AC-2: tapping "Cancel offer" asks "Cancel this offer?" with a 200-character note field and the buttons "Cancel offer" and "Keep offer"', async () => {
    plays.state.cancellable[`t1|${FUTURE}`] = [offerRow('o1')];
    await openDay(FUTURE);
    await waitFor(() => expect(offerButton('o1')).toBeTruthy());
    expect(screen.queryByTestId('cancel-offer-modal', H)).toBeNull();
    await openModal('o1');
    expect(modalNow().getByText('Cancel this offer?', H)).toBeTruthy();
    const field = noteField();
    expect(field.props.maxLength).toBe(200);
    expect(field.props.value ?? '').toBe('');
    expect(confirmButton()).toBeTruthy();
    expect(keepButton()).toBeTruthy();
    expect(cancelCalls()).toHaveLength(0);
  });

  it('AC-2: "Keep offer" closes the confirmation and sends nothing', async () => {
    plays.state.cancellable[`t1|${FUTURE}`] = [offerRow('o1')];
    await openDay(FUTURE);
    await waitFor(() => expect(offerButton('o1')).toBeTruthy());
    await openModal('o1');
    await fireEvent.changeText(noteField(), 'Sorry');
    await fireEvent.press(keepButton());
    await waitFor(() => expect(screen.queryByTestId('cancel-offer-modal', H)).toBeNull());
    expect(cancelCalls()).toHaveLength(0);
    expect(offerButton('o1')).toBeTruthy(); // the offer is still there
  });

  it('AC-3: pressing "Cancel offer" sends exactly one request with the offer and the trimmed note', async () => {
    plays.state.cancellable[`t1|${FUTURE}`] = [offerRow('o1'), offerRow('o2', 'Quinn Quitter')];
    await openDay(FUTURE);
    await waitFor(() => expect(cancelButtons()).toHaveLength(2));
    await openModal('o2');
    await fireEvent.changeText(noteField(), '  Rain is forecast, sorry!  ');
    await fireEvent.press(confirmButton());
    await waitFor(() => expect(screen.queryByTestId('cancel-offer-modal', H)).toBeNull());
    expect(cancelCalls()).toHaveLength(1);
    expect(plays.rpc).toHaveBeenCalledWith('cancel_replacement_offer', { p_offer: 'o2', p_note: 'Rain is forecast, sorry!' });
  });

  it.each([
    ['empty', ''],
    ['only spaces', '    '],
  ])('AC-3: an %s note is sent as no note', async (_name, typed) => {
    plays.state.cancellable[`t1|${FUTURE}`] = [offerRow('o1')];
    await openDay(FUTURE);
    await waitFor(() => expect(offerButton('o1')).toBeTruthy());
    await openModal('o1');
    if (typed) await fireEvent.changeText(noteField(), typed);
    await fireEvent.press(confirmButton());
    await waitFor(() => expect(cancelCalls()).toHaveLength(1));
    expect(cancelCalls()[0][1]).toEqual({ p_offer: 'o1', p_note: null });
  });

  it('AC-3: a second press while the request runs sends nothing; afterwards the offer has no "Cancel offer" button', async () => {
    plays.state.cancellable[`t1|${FUTURE}`] = [offerRow('o1')];
    let release: () => void = () => undefined;
    plays.state.cancelGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await openDay(FUTURE);
    await waitFor(() => expect(offerButton('o1')).toBeTruthy());
    await openModal('o1');
    await fireEvent.press(confirmButton());
    await fireEvent.press(confirmButton());
    await fireEvent.press(confirmButton());
    expect(cancelCalls()).toHaveLength(1);

    await act(async () => {
      release();
    });
    await waitFor(() => expect(screen.queryByTestId('cancel-offer-modal', H)).toBeNull());
    await waitFor(() => expect(offerButton('o1')).toBeNull());
    expect(cancelButtons()).toHaveLength(0);
    expect(cancelCalls()).toHaveLength(1);
    expect(listCalls().length).toBeGreaterThanOrEqual(2); // the offers were loaded again
  });

  it('AC-3: cancelling one offer leaves the button of the other offer', async () => {
    plays.state.cancellable[`t1|${FUTURE}`] = [offerRow('o1'), offerRow('o2', 'Quinn Quitter')];
    await openDay(FUTURE);
    await waitFor(() => expect(cancelButtons()).toHaveLength(2));
    await openModal('o1');
    await fireEvent.press(confirmButton());
    await waitFor(() => expect(offerButton('o1')).toBeNull());
    expect(offerButton('o2')).toBeTruthy();
  });

  it.each([
    ['server error', 'error' as const],
    ['no network', 'reject' as const],
  ])('AC-4: when the request fails (%s) a friendly message is shown, the note is kept and I can try again', async (_name, failure) => {
    plays.state.cancellable[`t1|${FUTURE}`] = [offerRow('o1')];
    plays.state.cancelFails = failure;
    await openDay(FUTURE);
    await waitFor(() => expect(offerButton('o1')).toBeTruthy());
    await openModal('o1');
    await fireEvent.changeText(noteField(), 'Sorry, rain');
    await fireEvent.press(confirmButton());

    const alert = await within(modal()).findByRole('alert', H);
    expect(within(alert).getByText('Could not cancel the offer. Please try again.', H)).toBeTruthy();
    expect(screen.queryByText(/secret-detail|XX000|internal|Network request|TypeError/i, H)).toBeNull();
    expect(noteField().props.value).toBe('Sorry, rain');
    expect(offerButton('o1')).toBeTruthy();

    // try again
    plays.state.cancelFails = false;
    await fireEvent.press(confirmButton());
    await waitFor(() => expect(screen.queryByTestId('cancel-offer-modal', H)).toBeNull());
    expect(cancelCalls()).toHaveLength(2);
    expect(cancelCalls()[1][1]).toEqual({ p_offer: 'o1', p_note: 'Sorry, rain' });
    await waitFor(() => expect(offerButton('o1')).toBeNull());
  });

  it('AC-4: after a failure "Keep offer" closes the confirmation and the offer stays', async () => {
    plays.state.cancellable[`t1|${FUTURE}`] = [offerRow('o1')];
    plays.state.cancelFails = 'error';
    await openDay(FUTURE);
    await waitFor(() => expect(offerButton('o1')).toBeTruthy());
    await openModal('o1');
    await fireEvent.press(confirmButton());
    await within(modal()).findByRole('alert', H);
    await fireEvent.press(keepButton());
    await waitFor(() => expect(screen.queryByTestId('cancel-offer-modal', H)).toBeNull());
    expect(offerButton('o1')).toBeTruthy();
    expect(cancelCalls()).toHaveLength(1);
  });

  it('AC-7: after cancelling, the play pop-up no longer lists the member who held a place as "(R)"', async () => {
    plays.state.cancellable[`t1|${FUTURE}`] = [offerRow('o1')];
    plays.state.replacements[`t1|${FUTURE}`] = ['Rita Replace'];
    plays.state.onCancelled = () => {
      plays.state.replacements[`t1|${FUTURE}`] = []; // the server no longer returns the cancelled place
    };
    await openDay(FUTURE);
    expect(await screen.findByText('Rita Replace', H)).toBeTruthy();
    await openModal('o1');
    await fireEvent.press(confirmButton());
    await waitFor(() => expect(screen.queryByText('Rita Replace', H)).toBeNull());
    expect(screen.queryByText('(R)', H)).toBeNull();
    expect(screen.getByText('Mia Member', H)).toBeTruthy(); // the team players stay
  });

  it('AC-8: after cancelling, the players are no longer "Already in an offer" and can be chosen for a new offer', async () => {
    plays.state.cancellable[`t1|${FUTURE}`] = [offerRow('o1')];
    offers.state.players = {
      t1: [
        { user_id: ME, external_id: null, name: 'Ivan Myself', is_owner: false, is_me: true, in_offer: false },
        { user_id: 'user-mia', external_id: null, name: 'Mia Member', is_owner: false, is_me: false, in_offer: true },
      ],
    };
    plays.state.onCancelled = () => {
      offers.state.players.t1 = offers.state.players.t1.map((p) => ({ ...p, in_offer: false }));
    };
    await openDay(FUTURE);
    await waitFor(() => expect(offerButton('o1')).toBeTruthy());
    await openModal('o1');
    await fireEvent.press(confirmButton());
    await waitFor(() => expect(offerButton('o1')).toBeNull());

    await fireEvent.press((await screen.findAllByRole('button', { name: 'Call for replacement', ...H }))[0]);
    await screen.findByRole('button', { name: 'Save offer', ...H });
    expect(screen.queryByText('Already in an offer', H)).toBeNull();
    await fireEvent.press(screen.getByRole('checkbox', { name: /Mia Member/, ...H }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save offer', ...H }));
    await waitFor(() => expect(offers.saves()).toHaveLength(1));
    expect(offers.saves()[0]).toEqual(expect.objectContaining({ team: 't1', date: FUTURE, userIds: ['user-mia'] }));
  });
});
