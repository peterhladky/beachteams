import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import { offers } from '../../helpers/offersMock';
import { ME, playTeam, SOMEONE_ELSE } from '../../helpers/playsMock';

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/offersMock').offers.client,
}));

const APP_DIR = './src/app';
const H = { hidden: true } as const;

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

// Today is Monday 2026-06-15.
const PAST = '2026-06-08';
const TODAY = '2026-06-15';
const FUTURE = '2026-06-22';

const OWNER = 'user-owner';
const MEMBER = 'user-member';

const realRpc = offers.rpc.getMockImplementation()! as (
  name: string,
  args: Record<string, unknown>,
) => Promise<unknown>;

beforeEach(() => {
  offers.reset();
  offers.rpc.mockImplementation(realRpc as never);
  jest.useFakeTimers({ now: new Date(`${TODAY}T12:00:00`), doNotFake: [...REAL_TIMERS_KEPT] });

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
    { id: 'u-cand-1', username: 'Carla Candidate' },
  ];
});

afterEach(() => {
  jest.useRealTimers();
});

const seed = (...teams: ReturnType<typeof playTeam>[]) => offers.plays.seed(...teams);
const names = (value: Record<string, { name: string; is_owner: boolean; is_external: boolean }[]>) => {
  offers.plays.state.names = value;
};

async function openCalendar() {
  await renderRouter(APP_DIR, { initialUrl: '/' });
  await screen.findByRole('button', { name: 'Previous month', ...H });
}

const select = (date: string) => screen.getByTestId(`day-select-${date}`, H);
async function selectDay(date: string) {
  await openCalendar();
  await fireEvent.press(await screen.findByTestId(`day-select-${date}`, H));
  await screen.findByTestId('day-section', H);
}
const section = () => within(screen.getByTestId('day-section', H));
const cards = () => section().queryAllByTestId(/^section-play-/, H);
const card = (teamId: string) => within(screen.getByTestId(`section-play-${teamId}`, H));
const plusIn = (teamId: string) => card(teamId).queryAllByRole('button', { name: 'Call for replacement', ...H });

function textOf(node: Parameters<typeof within>[0]): string[] {
  return within(node)
    .queryAllByText(/./, H)
    .map((n) => [n.props.children].flat().join(''));
}

/** Failing function calls for one team only, so one play can fail while the others stay readable. */
function failNamesOf(teamId: string) {
  offers.rpc.mockImplementation(((name: string, args: Record<string, unknown>) =>
    name === 'play_player_names' && args.p_team === teamId
      ? Promise.resolve({ data: null, error: { message: 'internal: names-secret-detail', code: 'XX000' } })
      : realRpc(name, args)) as never);
}

describe('REQ-121: day details section under the Month calendar', () => {
  // ------------------------------------------------------------------ AC-5
  it('AC-5: a selected day lists its plays under the calendar, in the same screen, ordered by start then end time', async () => {
    seed(
      playTeam({ id: 't1', place: 'Alpha', court: '3', start_time: '18:00:00', end_time: '19:30:00' }),
      playTeam({ id: 't2', place: 'Bravo', court: '7', start_time: '09:05:00', end_time: '10:15:00' }),
      playTeam({ id: 't3', place: 'Charlie', court: '5', start_time: '18:00:00', end_time: '18:45:00' }),
    );
    await selectDay(TODAY);
    await waitFor(() => expect(cards()).toHaveLength(3));
    expect(cards().map((c) => String(c.props.testID))).toEqual(['section-play-t2', 'section-play-t3', 'section-play-t1']);

    const bravo = textOf(cards()[0]).join('|');
    expect(bravo).toContain('Bravo');
    expect(bravo).toContain('7');
    expect(bravo).toContain('09:05');
    expect(bravo).toContain('10:15');
    expect(bravo).not.toContain('09:05:00');
    const alpha = textOf(cards()[2]).join('|');
    expect(alpha).toContain('Alpha');
    expect(alpha).toContain('3');
    expect(alpha).toContain('18:00');
    expect(alpha).toContain('19:30');
    expect(textOf(cards()[1]).join('|')).toContain('18:45');
  });

  it('AC-5: the section is not a pop-up and stays on the Month tab', async () => {
    seed(playTeam({ id: 't1', place: 'Alpha' }));
    names({ t1: [{ name: 'Mia Member', is_owner: false, is_external: false }] });
    await selectDay(TODAY);
    expect(await section().findByText('Mia Member', H)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Close', ...H })).toBeNull();
    expect(screen.queryByTestId('day-view', H)).toBeNull();
    expect(screen.getByRole('tab', { name: 'Month', ...H }).props.accessibilityState?.selected).toBe(true);
    // the calendar is still there
    expect(screen.getByTestId(`day-${TODAY}`, H)).toBeTruthy();
    expect(screen.getByTestId('month-title', H)).toBeTruthy();
  });

  it('AC-5: only the plays of the selected day are listed', async () => {
    seed(
      playTeam({ id: 't1', place: 'Alpha', weekday: 1 }),
      playTeam({ id: 't2', place: 'Bravo', weekday: 2 }),
    );
    names({
      t1: [{ name: 'Mia Member', is_owner: false, is_external: false }],
      t2: [{ name: 'Bruno Bravo', is_owner: false, is_external: false }],
    });
    await selectDay(TODAY);
    expect(await section().findByText('Mia Member', H)).toBeTruthy();
    expect(cards()).toHaveLength(1);
    expect(section().queryByText('Bruno Bravo', H)).toBeNull();
    // details are only fetched for the plays of the selected day
    expect(offers.rpc).not.toHaveBeenCalledWith('play_player_names', expect.objectContaining({ p_team: 't2' }));

    await fireEvent.press(select('2026-06-16'));
    expect(await section().findByText('Bruno Bravo', H)).toBeTruthy();
    expect(section().queryByText('Mia Member', H)).toBeNull();
    expect(cards()).toHaveLength(1);
  });

  it('AC-5: team players come first with "(owner)" / "(external)" tags, then each replacement as "(R)" followed by the name', async () => {
    seed(playTeam({ id: 't1', place: 'Alpha' }), playTeam({ id: 't2', place: 'Bravo', start_time: '20:00:00', end_time: '21:00:00' }));
    names({
      t1: [
        { name: 'Olivia Owner', is_owner: true, is_external: false },
        { name: 'Mia Member', is_owner: false, is_external: false },
        { name: 'Zoe Extern', is_owner: false, is_external: true },
      ],
      t2: [{ name: 'Bruno Bravo', is_owner: true, is_external: false }],
    });
    offers.plays.state.replacements[`t1|${TODAY}`] = ['Rita Replace', 'Ralf Relief'];
    await selectDay(TODAY);
    expect(await card('t1').findByText('Rita Replace', H)).toBeTruthy();
    expect(await card('t2').findByText('Bruno Bravo', H)).toBeTruthy();

    const t = textOf(screen.getByTestId('section-play-t1', H));
    const at = (s: string) => t.indexOf(s);
    expect(at('Olivia Owner')).toBeGreaterThanOrEqual(0);
    expect(t.join('|')).toContain('(owner)');
    expect(t.join('|')).toContain('(external)');
    expect(t.filter((s) => s === '(R)')).toHaveLength(2);
    expect(at('(R)')).toBeGreaterThan(at('Mia Member'));
    expect(at('(R)')).toBeGreaterThan(at('Zoe Extern'));
    expect(t[at('Rita Replace') - 1]).toBe('(R)');
    expect(t[at('Ralf Relief') - 1]).toBe('(R)');
    expect(t[at('Mia Member') - 1]).not.toBe('(R)');
    expect(card('t1').getAllByLabelText('replacement', H)).toHaveLength(2);
    // the replacements of team 1 are not shown under team 2
    expect(textOf(screen.getByTestId('section-play-t2', H)).join('|')).not.toContain('(R)');
    expect(offers.rpc).toHaveBeenCalledWith('play_replacements', { p_team: 't1', p_play_date: TODAY });
  });

  it('AC-5: only names are read, through the existing functions (no tables, no contact details)', async () => {
    seed(playTeam({ id: 't1', place: 'Alpha' }));
    names({ t1: [{ name: 'Zoe Extern', is_owner: false, is_external: true }] });
    offers.plays.state.replacements[`t1|${TODAY}`] = ['Rita Replace'];
    await selectDay(TODAY);
    await section().findByText('Rita Replace', H);
    const all = textOf(screen.getByTestId('day-section', H)).join('|');
    expect(all).not.toMatch(/@/);
    expect(all).not.toMatch(/e-?mail|phone|whatsapp/i);
    // REQ-45: only the member's own language read (profile_private) is allowed.
    expect(offers.from.mock.calls.filter(([table]) => table !== 'profile_private')).toHaveLength(0);
  });

  it('AC-5: a play where I only hold a replacement place shows its players and replacements too', async () => {
    seed(playTeam({ id: 't1', place: 'Alpha', member_ids: [SOMEONE_ELSE] }));
    offers.plays.state.holding = [`t1|${TODAY}`];
    names({ t1: [{ name: 'Mia Member', is_owner: false, is_external: false }] });
    offers.plays.state.replacements[`t1|${TODAY}`] = ['Ivan Myself'];
    await selectDay(TODAY);
    expect(await card('t1').findByText('Mia Member', H)).toBeTruthy();
    expect(await card('t1').findByText('Ivan Myself', H)).toBeTruthy();
    expect(card('t1').getByText('(R)', H)).toBeTruthy();
  });

  it('AC-5: when the players of one play cannot be loaded, a friendly message is shown for it and the other plays stay readable', async () => {
    seed(
      playTeam({ id: 't1', place: 'Alpha' }),
      playTeam({ id: 't2', place: 'Bravo', start_time: '20:00:00', end_time: '21:00:00' }),
    );
    names({
      t1: [{ name: 'Mia Member', is_owner: false, is_external: false }],
      t2: [{ name: 'Bruno Bravo', is_owner: false, is_external: false }],
    });
    failNamesOf('t1');
    await selectDay(TODAY);
    expect(await card('t1').findByText(/could not load the players/i, H)).toBeTruthy();
    expect(await card('t2').findByText('Bruno Bravo', H)).toBeTruthy();
    expect(screen.queryByText(/secret-detail|XX000/, H)).toBeNull();
    expect(card('t2').queryByText(/could not load/i, H)).toBeNull();
  });

  it('AC-5: when only the replacements cannot be loaded the players stay and a friendly message is shown', async () => {
    seed(playTeam({ id: 't1', place: 'Alpha' }));
    names({ t1: [{ name: 'Mia Member', is_owner: false, is_external: false }] });
    offers.plays.state.replacementsFails = 'error';
    await selectDay(TODAY);
    expect(await card('t1').findByText(/could not load the replacements/i, H)).toBeTruthy();
    expect(card('t1').getByText('Mia Member', H)).toBeTruthy();
    expect(screen.queryByText(/secret-detail|XX000/, H)).toBeNull();
  });

  // ------------------------------------------------------------------ AC-6
  it('AC-6: a play today or later of my team has a small "+" button named "Call for replacement"', async () => {
    seed(playTeam({ id: 't1', place: 'Alpha' }));
    await selectDay(TODAY);
    expect(plusIn('t1')).toHaveLength(1);
    expect(within(plusIn('t1')[0]).getByText('+', H)).toBeTruthy();

    await fireEvent.press(select(FUTURE));
    await waitFor(() => expect(plusIn('t1')).toHaveLength(1));
  });

  it('AC-6: there is no big "Call for replacement" button, only the small "+" (one per play)', async () => {
    seed(
      playTeam({ id: 't1', place: 'Alpha' }),
      playTeam({ id: 't2', place: 'Bravo', start_time: '20:00:00', end_time: '21:00:00' }),
    );
    await selectDay(FUTURE);
    await waitFor(() => expect(cards()).toHaveLength(2));
    expect(section().queryAllByRole('button', { name: 'Call for replacement', ...H })).toHaveLength(2);
    expect(plusIn('t1')).toHaveLength(1);
    expect(plusIn('t2')).toHaveLength(1);
    expect(screen.queryByText('Call for replacement', H)).toBeNull();
  });

  it('AC-6: a play on a past day has no "+" button (the same screen shows it for a later day)', async () => {
    seed(playTeam({ id: 't1', place: 'Alpha' }));
    await selectDay(PAST);
    await waitFor(() => expect(cards()).toHaveLength(1));
    expect(plusIn('t1')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Call for replacement', ...H })).toBeNull();

    await fireEvent.press(select(TODAY));
    await waitFor(() => expect(plusIn('t1')).toHaveLength(1));
  });

  it('AC-6: a play I only hold as a replacement player has no "+" button', async () => {
    seed(playTeam({ id: 't1', place: 'Alpha', member_ids: [SOMEONE_ELSE] }));
    offers.plays.state.holding = [`t1|${FUTURE}`];
    names({ t1: [{ name: 'Mia Member', is_owner: false, is_external: false }] });
    await selectDay(FUTURE);
    expect(await card('t1').findByText('Mia Member', H)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Call for replacement', ...H })).toBeNull();
  });

  it('AC-6: tapping "+" opens the replacement offer form of that play', async () => {
    seed(
      playTeam({ id: 't1', place: 'Alpha' }),
      playTeam({ id: 't2', place: 'Bravo', start_time: '20:00:00', end_time: '21:00:00' }),
    );
    offers.state.players.t2 = [
      { user_id: ME, external_id: null, name: 'Ivan Myself', is_owner: false, is_me: true, in_offer: false },
      { user_id: 'user-b', external_id: null, name: 'Bruno Bravo', is_owner: true, is_me: false, in_offer: false },
    ];
    await selectDay(FUTURE);
    await waitFor(() => expect(cards()).toHaveLength(2));
    await fireEvent.press(plusIn('t2')[0]);
    expect(await screen.findByRole('button', { name: 'Save offer', ...H })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Replacement offer', ...H })).toBeTruthy();
    expect(offers.rpc).toHaveBeenCalledWith('replacement_offer_players', { p_team: 't2', p_play_date: FUTURE });
    expect(screen.getByRole('checkbox', { name: /Bruno Bravo/, ...H })).toBeTruthy();
  });

  it('AC-6: the form works as before: select players, Save offer, and a confirmation is shown', async () => {
    seed(playTeam({ id: 't1', place: 'Alpha' }));
    await selectDay(FUTURE);
    await fireEvent.press((await waitFor(() => { const b = plusIn('t1'); expect(b).toHaveLength(1); return b; }))[0]);
    await screen.findByRole('button', { name: 'Save offer', ...H });
    await fireEvent.press(screen.getByRole('checkbox', { name: /Mia Member/, ...H }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save offer', ...H }));
    expect(await screen.findByText('Offer saved.', H)).toBeTruthy();
    expect(offers.saves()).toHaveLength(1);
    expect(offers.saves()[0]).toEqual(expect.objectContaining({ team: 't1', date: FUTURE, userIds: [MEMBER] }));
    expect(screen.queryByRole('button', { name: 'Save offer', ...H })).toBeNull();
  });

  it('AC-6: the form shows its message when nobody is selected and Cancel closes it without saving', async () => {
    seed(playTeam({ id: 't1', place: 'Alpha' }));
    await selectDay(TODAY);
    await fireEvent.press((await waitFor(() => { const b = plusIn('t1'); expect(b).toHaveLength(1); return b; }))[0]);
    await screen.findByRole('button', { name: 'Save offer', ...H });
    await fireEvent.press(screen.getByRole('button', { name: 'Save offer', ...H }));
    const alert = await screen.findByRole('alert', H);
    expect(within(alert).getByText(/select at least one player/i, H)).toBeTruthy();
    expect(offers.saves()).toHaveLength(0);

    await fireEvent.press(screen.getByRole('button', { name: 'Cancel', ...H }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save offer', ...H })).toBeNull());
    expect(offers.saves()).toHaveLength(0);
    expect(screen.getByTestId('day-section', H)).toBeTruthy();
  });

  // ------------------------------------------------------------------ AC-7
  it('AC-7: with no day selected the section shows a short hint to select a day', async () => {
    seed(playTeam({ id: 't1', place: 'Alpha' }));
    await openCalendar();
    expect(await screen.findByText('Select a day to see its plays.', H)).toBeTruthy();
    expect(screen.queryByText('No plays on this day.', H)).toBeNull();
    expect(screen.queryByTestId(/^section-play-/, H)).toBeNull();
  });

  it('AC-7: the hint is replaced by the plays once a day is selected', async () => {
    seed(playTeam({ id: 't1', place: 'Alpha' }));
    await selectDay(TODAY);
    expect(screen.queryByText('Select a day to see its plays.', H)).toBeNull();
    expect(cards()).toHaveLength(1);
  });

  it('AC-7: a selected day without plays shows a friendly "no plays" message', async () => {
    seed(playTeam({ id: 't1', place: 'Alpha' }));
    await selectDay('2026-06-17');
    expect(await section().findByText('No plays on this day.', H)).toBeTruthy();
    expect(cards()).toHaveLength(0);
    expect(screen.queryByText('Select a day to see its plays.', H)).toBeNull();
  });

  it('AC-7: while the plays of the month load, the loading indicator is shown (no hint about plays)', async () => {
    let release: () => void = () => undefined;
    offers.plays.state.playsGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    seed(playTeam({ id: 't1', place: 'Alpha' }));
    await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(await screen.findByLabelText(/loading plays/i, H)).toBeTruthy();
    expect(screen.queryByText('No plays on this day.', H)).toBeNull();
    expect(screen.queryByText('Select a day to see its plays.', H)).toBeNull();
    release();
    await waitFor(() => expect(screen.queryByLabelText(/loading plays/i, H)).toBeNull());
    expect(await screen.findByText('Select a day to see its plays.', H)).toBeTruthy();
  });

  it('AC-7: when the month cannot be loaded the friendly error and "Try again" stay, without server details', async () => {
    seed(playTeam({ id: 't1', place: 'Alpha' }));
    offers.plays.state.playsFails = 'error';
    await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(await screen.findByTestId('plays-error', H)).toBeTruthy();
    expect(screen.queryByText(/secret-detail|XX000/, H)).toBeNull();
    offers.plays.state.playsFails = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Try again', ...H }));
    await waitFor(() => expect(screen.queryByTestId('plays-error', H)).toBeNull());
    expect(await screen.findByText('Select a day to see its plays.', H)).toBeTruthy();
  });
});
