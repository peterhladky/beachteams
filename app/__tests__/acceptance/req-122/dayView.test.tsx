import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import { backend, playTeam } from '../../helpers/playsMock';

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/playsMock').backend.client,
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

function setToday(iso: string) {
  jest.useFakeTimers({ now: new Date(`${iso}T12:00:00`), doNotFake: [...REAL_TIMERS_KEPT] });
}

const H = { hidden: true } as const;

beforeEach(() => {
  backend.reset();
  setToday('2026-06-15'); // a Monday
});

afterEach(() => {
  jest.useRealTimers();
});

async function openCalendar() {
  await renderRouter(APP_DIR, { initialUrl: '/' });
  await screen.findByRole('tab', { name: 'Month', ...H });
}

const tab = (name: 'Month' | 'Day') => screen.getByRole('tab', { name, ...H });
const isSelected = (name: 'Month' | 'Day') => tab(name).props.accessibilityState?.selected === true;
const dayView = () => screen.getByTestId('day-view', H);
const dayTitle = () => {
  const node = within(dayView()).getByTestId('day-title', H);
  return [node.props.children].flat().join('');
};
const monthTitle = () => String(screen.getByTestId('month-title', H).props.children);
const playItems = () => within(dayView()).queryAllByTestId(/^day-play-/, H);
const playItem = (teamId: string) => within(dayView()).getByTestId(`day-play-${teamId}`, H);
const expanded = (teamId: string) => playItem(teamId).props.accessibilityState?.expanded === true;
const prevDay = () => screen.getByRole('button', { name: 'Previous day', ...H });
const nextDay = () => screen.getByRole('button', { name: 'Next day', ...H });

function textOf(node: Parameters<typeof within>[0]): string {
  return within(node)
    .queryAllByText(/./, H)
    .map((n) => [n.props.children].flat().join(''))
    .join(' | ');
}

async function openDayTab() {
  await fireEvent.press(tab('Day'));
  await screen.findByTestId('day-view', H);
}

type TreeNode = { children?: (TreeNode | string)[] | null };

/** All text strings of the rendered tree, in reading order. */
function texts(): string[] {
  const out: string[] = [];
  const walk = (n: TreeNode | string | null | undefined | (TreeNode | string)[]): void => {
    if (n == null) return;
    if (Array.isArray(n)) {
      n.forEach(walk);
      return;
    }
    if (typeof n === 'string') {
      out.push(n);
      return;
    }
    (n.children ?? []).forEach(walk);
  };
  walk(screen.toJSON() as TreeNode | TreeNode[] | null);
  return out;
}

describe('REQ-122: Month/Day tabs and an inline-expanding day view in the Play calendar', () => {
  it('AC-1: two tabs "Month" and "Day" are shown, "Month" is selected and the month calendar is shown', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha' }));
    await openCalendar();
    expect(tab('Month')).toBeTruthy();
    expect(tab('Day')).toBeTruthy();
    expect(isSelected('Month')).toBe(true);
    expect(isSelected('Day')).toBe(false);
    expect(monthTitle()).toBe('June 2026');
    expect(screen.getByTestId('day-2026-06-15', H)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Next month', ...H })).toBeTruthy();
    expect(screen.queryByTestId('day-view', H)).toBeNull();
  });

  it('AC-2: with no day selected, the Day tab shows the day of today', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha' }));
    await openCalendar();
    await openDayTab();
    expect(isSelected('Day')).toBe(true);
    expect(isSelected('Month')).toBe(false);
    expect(dayTitle()).toMatch(/15/);
    expect(dayTitle()).toMatch(/June/);
    expect(dayTitle()).toMatch(/2026/);
    await waitFor(() => expect(playItems()).toHaveLength(1)); // Monday
  });

  it('AC-2: the selected day is kept when switching between Month and Day, and the month follows it', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha', weekday: 3 })); // Wednesdays
    await openCalendar();
    await fireEvent.press(screen.getByRole('button', { name: 'Next month', ...H }));
    await waitFor(() => expect(monthTitle()).toBe('July 2026'));
    await screen.findByTestId('day-select-2026-07-08', H);
    await fireEvent.press(screen.getByTestId('day-select-2026-07-08', H));
    await screen.findByTestId('day-section', H); // REQ-121: a tap only selects the day
    await fireEvent.press(tab('Day'));
    await screen.findByTestId('day-view', H);
    expect(dayTitle()).toMatch(/July/);
    expect(dayTitle()).toMatch(/\b8\b/);

    await fireEvent.press(tab('Month'));
    await waitFor(() => expect(monthTitle()).toBe('July 2026'));
    expect(isSelected('Month')).toBe(true);
    expect(screen.queryByTestId('day-view', H)).toBeNull();

    await fireEvent.press(tab('Day'));
    await screen.findByTestId('day-view', H);
    expect(dayTitle()).toMatch(/July/);
    expect(dayTitle()).toMatch(/\b8\b/);
    await waitFor(() => expect(playItems()).toHaveLength(1));
  });

  it('AC-2: after moving the day in the Day tab, the Month tab shows the month containing it', async () => {
    setToday('2026-06-30');
    await openCalendar();
    await openDayTab();
    await fireEvent.press(nextDay());
    await waitFor(() => expect(dayTitle()).toMatch(/July/));
    await fireEvent.press(tab('Month'));
    await waitFor(() => expect(monthTitle()).toBe('July 2026'));
  });

  // REQ-121 replaced AC-3: tapping a day cell selects the day on the Month tab (details under the calendar).
  it('AC-3: tapping a day cell (outside a play) selects the Day tab showing that day', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha', weekday: 3 })); // Wednesdays: 06-10 has a play
    await openCalendar();
    await screen.findByTestId('day-select-2026-06-10', H);
    await fireEvent.press(screen.getByTestId('day-select-2026-06-10', H));
    await screen.findByTestId('day-section', H);
    expect(isSelected('Month')).toBe(true);
    expect(isSelected('Day')).toBe(false);
    expect(screen.queryByTestId('day-view', H)).toBeNull();
    expect(screen.getByTestId('day-select-2026-06-10', H).props.accessibilityState?.selected).toBe(true);
    await waitFor(() => expect(within(screen.getByTestId('day-section', H)).queryAllByTestId(/^section-play-/, H)).toHaveLength(1));
  });

  it('AC-3: tapping a day without plays also opens the Day tab for that day', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha' }));
    await openCalendar();
    await fireEvent.press(await screen.findByTestId('day-select-2026-06-17', H));
    await screen.findByTestId('day-section', H);
    expect(screen.queryByTestId('day-view', H)).toBeNull();
    expect(isSelected('Month')).toBe(true);
    expect(await within(screen.getByTestId('day-section', H)).findByText(/no plays/i, H)).toBeTruthy();
  });

  it('AC-3: tapping a play inside the cell opens its pop-up and the tab does not change', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha' }));
    backend.state.names = { t1: [{ name: 'Olivia Owner', is_owner: true, is_external: false }] };
    await openCalendar();
    const cell = await screen.findByTestId('day-2026-06-15', H);
    await fireEvent.press(await within(cell).findByRole('button', { name: /Alpha/, ...H }));
    expect(await screen.findByText('Olivia Owner', H)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Close', ...H })).toBeNull(); // REQ-121: no pop-up
    expect(isSelected('Month')).toBe(true);
    expect(isSelected('Day')).toBe(false);
    expect(screen.queryByTestId('day-view', H)).toBeNull();
  });

  it('AC-4: the date is shown and plays are listed by start time (then end time), each with place, court and HH:MM times', async () => {
    backend.seed(
      playTeam({ id: 't1', place: 'Alpha', court: '3', start_time: '18:00:00', end_time: '19:30:00' }),
      playTeam({ id: 't2', place: 'Bravo', court: '7', start_time: '09:05:00', end_time: '10:15:00' }),
      playTeam({ id: 't3', place: 'Charlie', court: '5', start_time: '18:00:00', end_time: '18:45:00' }),
    );
    await openCalendar();
    await openDayTab();
    await waitFor(() => expect(playItems()).toHaveLength(3));
    expect(dayTitle()).toMatch(/15/);
    expect(dayTitle()).toMatch(/June/);

    const items = playItems();
    const order = items.map((n) => String(n.props.testID));
    expect(order).toEqual(['day-play-t2', 'day-play-t3', 'day-play-t1']);

    const bravo = textOf(items[0]);
    expect(bravo).toContain('Bravo');
    expect(bravo).toContain('7');
    expect(bravo).toContain('09:05');
    expect(bravo).toContain('10:15');
    expect(bravo).not.toContain('09:05:00');
    const alpha = textOf(items[2]);
    expect(alpha).toContain('Alpha');
    expect(alpha).toContain('3');
    expect(alpha).toContain('18:00');
    expect(alpha).toContain('19:30');
  });

  it('AC-4: only the plays of the shown day are listed', async () => {
    backend.seed(
      playTeam({ id: 't1', place: 'Alpha', weekday: 1 }),
      playTeam({ id: 't2', place: 'Bravo', weekday: 2 }),
    );
    await openCalendar();
    await openDayTab();
    await waitFor(() => expect(playItems()).toHaveLength(1));
    expect(within(dayView()).queryByText(/Bravo/, H)).toBeNull();
    expect(within(dayView()).getAllByText(/Alpha/, H).length).toBeGreaterThan(0);
  });

  it('AC-5: tapping a play expands it inline (no pop-up) with the team players, tags and then the replacements', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha' }), playTeam({ id: 't2', place: 'Bravo', start_time: '20:00:00', end_time: '21:00:00' }));
    backend.state.names = {
      t1: [
        { name: 'Olivia Owner', is_owner: true, is_external: false },
        { name: 'Mia Member', is_owner: false, is_external: false },
        { name: 'Zoe Extern', is_owner: false, is_external: true },
      ],
      t2: [{ name: 'Bruno Bravo', is_owner: true, is_external: false }],
    };
    backend.state.replacements['t1|2026-06-15'] = ['Rita Replace', 'Ralf Relief'];
    await openCalendar();
    await openDayTab();
    await waitFor(() => expect(playItems()).toHaveLength(2));
    expect(expanded('t1')).toBe(false);
    expect(within(dayView()).queryByText('Mia Member', H)).toBeNull();

    await fireEvent.press(playItem('t1'));
    expect(await within(dayView()).findByText('Mia Member', H)).toBeTruthy();
    expect(await within(dayView()).findByText('Rita Replace', H)).toBeTruthy();
    expect(expanded('t1')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Close', ...H })).toBeNull(); // no pop-up
    expect(within(dayView()).queryByText('Bruno Bravo', H)).toBeNull();
    expect(backend.rpc).toHaveBeenCalledWith('play_player_names', expect.objectContaining({ p_team: 't1' }));
    expect(backend.rpc).toHaveBeenCalledWith('play_replacements', { p_team: 't1', p_play_date: '2026-06-15' });

    const t = texts();
    const at = (s: string) => t.indexOf(s);
    expect(at('Olivia Owner')).toBeGreaterThanOrEqual(0);
    expect(t.join('|')).toContain('(owner)');
    expect(t.join('|')).toContain('(external)');
    expect(screen.getAllByText('(R)', H)).toHaveLength(2);
    expect(at('(R)')).toBeGreaterThan(at('Mia Member'));
    expect(at('(R)')).toBeGreaterThan(at('Zoe Extern'));
    expect(t[at('Rita Replace') - 1]).toBe('(R)');
    expect(t[at('Ralf Relief') - 1]).toBe('(R)');
    expect(t[at('Mia Member') - 1]).not.toBe('(R)');
    expect(screen.getAllByLabelText('replacement', H)).toHaveLength(2);
  });

  it('AC-5: only name data is read, through the existing functions', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha' }));
    backend.state.names = { t1: [{ name: 'Mia Member', is_owner: false, is_external: false }] };
    backend.state.replacements['t1|2026-06-15'] = ['Rita Replace'];
    await openCalendar();
    await openDayTab();
    await waitFor(() => expect(playItems()).toHaveLength(1));
    await fireEvent.press(playItem('t1'));
    await within(dayView()).findByText('Rita Replace', H);
    const all = texts().join('|');
    expect(all).not.toMatch(/@/);
    expect(all).not.toMatch(/e-?mail|charge|phone/i);
    expect(backend.from.mock.calls.filter(([table]) => table !== 'profile_private')).toHaveLength(0);
  });

  it('AC-5: no "Call for replacement" button is offered in the day view', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha' }));
    backend.state.names = { t1: [{ name: 'Mia Member', is_owner: false, is_external: false }] };
    await openCalendar();
    await openDayTab();
    await waitFor(() => expect(playItems()).toHaveLength(1));
    await fireEvent.press(playItem('t1'));
    await within(dayView()).findByText('Mia Member', H);
    expect(screen.queryByRole('button', { name: /call for replacement/i, ...H })).toBeNull();
  });

  it('AC-6: tapping an expanded play collapses it; tapping another play collapses the first and expands the other', async () => {
    backend.seed(
      playTeam({ id: 't1', place: 'Alpha' }),
      playTeam({ id: 't2', place: 'Bravo', start_time: '20:00:00', end_time: '21:00:00' }),
    );
    backend.state.names = {
      t1: [{ name: 'Mia Member', is_owner: false, is_external: false }],
      t2: [{ name: 'Bruno Bravo', is_owner: false, is_external: false }],
    };
    await openCalendar();
    await openDayTab();
    await waitFor(() => expect(playItems()).toHaveLength(2));

    await fireEvent.press(playItem('t1'));
    await within(dayView()).findByText('Mia Member', H);
    expect(expanded('t1')).toBe(true);

    await fireEvent.press(playItem('t1'));
    await waitFor(() => expect(within(dayView()).queryByText('Mia Member', H)).toBeNull());
    expect(expanded('t1')).toBe(false);

    await fireEvent.press(playItem('t1'));
    await within(dayView()).findByText('Mia Member', H);
    await fireEvent.press(playItem('t2'));
    await within(dayView()).findByText('Bruno Bravo', H);
    expect(expanded('t2')).toBe(true);
    expect(expanded('t1')).toBe(false);
    expect(within(dayView()).queryByText('Mia Member', H)).toBeNull();
  });

  it('AC-7: "Next day" and "Previous day" show the neighbouring day and load its plays', async () => {
    backend.seed(
      playTeam({ id: 't1', place: 'Alpha', weekday: 1 }),
      playTeam({ id: 't2', place: 'Bravo', weekday: 2 }),
    );
    await openCalendar();
    await openDayTab();
    await waitFor(() => expect(playItems()).toHaveLength(1));
    expect(playItem('t1')).toBeTruthy();

    await fireEvent.press(nextDay());
    await waitFor(() => expect(dayTitle()).toMatch(/\b16\b/));
    await waitFor(() => expect(playItem('t2')).toBeTruthy());
    expect(within(dayView()).queryByTestId('day-play-t1', H)).toBeNull();

    await fireEvent.press(prevDay());
    await fireEvent.press(prevDay());
    await waitFor(() => expect(dayTitle()).toMatch(/\b14\b/));
    expect(within(dayView()).getByTestId('day-empty', H)).toBeTruthy(); // Sunday
  });

  it('AC-7: next day from the last day of a month shows the first of the next month and loads that month', async () => {
    setToday('2026-06-30'); // Tuesday
    backend.seed(
      playTeam({ id: 't1', place: 'Alpha', weekday: 2 }),
      playTeam({ id: 't2', place: 'Bravo', weekday: 3 }), // Wednesday 2026-07-01
    );
    await openCalendar();
    await openDayTab();
    await waitFor(() => expect(playItems()).toHaveLength(1));
    await fireEvent.press(nextDay());
    await waitFor(() => expect(dayTitle()).toMatch(/July/));
    expect(dayTitle()).toMatch(/\b1\b/);
    await waitFor(() => expect(playItem('t2')).toBeTruthy());
    expect(backend.playsCalls().at(-1)).toEqual([2026, 7]);

    await fireEvent.press(prevDay());
    await waitFor(() => expect(dayTitle()).toMatch(/June/));
    expect(dayTitle()).toMatch(/30/);
    await waitFor(() => expect(playItem('t1')).toBeTruthy());
  });

  it('AC-7: next day from 31 December shows 1 January of the next year; previous day goes back', async () => {
    setToday('2026-12-31'); // Thursday
    backend.seed(
      playTeam({ id: 't1', place: 'Alpha', weekday: 4, season_start: '2026-01-01', season_end: '2027-12-31' }),
      playTeam({ id: 't2', place: 'Bravo', weekday: 5, season_start: '2026-01-01', season_end: '2027-12-31' }), // Friday 2027-01-01
    );
    await openCalendar();
    await openDayTab();
    await waitFor(() => expect(playItems()).toHaveLength(1));
    await fireEvent.press(nextDay());
    await waitFor(() => expect(dayTitle()).toMatch(/2027/));
    expect(dayTitle()).toMatch(/January/);
    expect(dayTitle()).toMatch(/\b1\b/);
    await waitFor(() => expect(playItem('t2')).toBeTruthy());
    expect(backend.playsCalls().at(-1)).toEqual([2027, 1]);

    await fireEvent.press(prevDay());
    await waitFor(() => expect(dayTitle()).toMatch(/2026/));
    expect(dayTitle()).toMatch(/December/);
    expect(dayTitle()).toMatch(/31/);
    await waitFor(() => expect(playItem('t1')).toBeTruthy());
  });

  it('AC-7: previous day from 1 January shows 31 December of the previous year', async () => {
    setToday('2027-01-01');
    backend.seed(playTeam({ id: 't1', place: 'Alpha', weekday: 4, season_start: '2026-01-01', season_end: '2027-12-31' }));
    await openCalendar();
    await openDayTab();
    await fireEvent.press(prevDay());
    await waitFor(() => expect(dayTitle()).toMatch(/2026/));
    expect(dayTitle()).toMatch(/December/);
    await waitFor(() => expect(playItem('t1')).toBeTruthy());
    expect(backend.playsCalls().at(-1)).toEqual([2026, 12]);
  });

  it('AC-8: a day without plays shows a friendly message and tabs and day buttons stay usable', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha', weekday: 2 })); // Tuesdays; today Monday is empty
    await openCalendar();
    await openDayTab();
    const empty = await within(dayView()).findByTestId('day-empty', H);
    expect(textOf(empty)).toMatch(/no plays/i);
    expect(playItems()).toHaveLength(0);
    expect(tab('Month')).toBeTruthy();
    expect(tab('Day')).toBeTruthy();

    await fireEvent.press(nextDay());
    await waitFor(() => expect(playItem('t1')).toBeTruthy());
    expect(within(dayView()).queryByTestId('day-empty', H)).toBeNull();
    await fireEvent.press(prevDay());
    await fireEvent.press(prevDay());
    await waitFor(() => expect(within(dayView()).getByTestId('day-empty', H)).toBeTruthy());

    await fireEvent.press(tab('Month'));
    await waitFor(() => expect(monthTitle()).toBe('June 2026'));
  });

  it('AC-8: while the plays load a loading indicator is shown and the tabs and day buttons stay visible', async () => {
    let release: () => void = () => undefined;
    backend.state.playsGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    backend.seed(playTeam({ id: 't1', place: 'Alpha' }));
    await openCalendar();
    await fireEvent.press(tab('Day'));
    await screen.findByTestId('day-view', H);
    expect(await screen.findByLabelText(/loading/i, H)).toBeTruthy();
    expect(within(dayView()).queryByTestId('day-empty', H)).toBeNull();
    expect(prevDay()).toBeTruthy();
    expect(nextDay()).toBeTruthy();
    release();
    await waitFor(() => expect(playItems()).toHaveLength(1));
    expect(screen.queryByLabelText(/loading/i, H)).toBeNull();
  });

  it('AC-8: when loading fails a friendly error and "Try again" are shown, without server details; Try again reloads', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha' }));
    backend.state.playsFails = 'error';
    await openCalendar();
    await fireEvent.press(tab('Day'));
    await screen.findByTestId('day-view', H);
    expect(await screen.findByTestId('plays-error', H)).toBeTruthy();
    expect(screen.queryByText(/secret-detail|XX000/, H)).toBeNull();
    expect(prevDay()).toBeTruthy();
    expect(nextDay()).toBeTruthy();
    expect(within(dayView()).queryByTestId('day-empty', H)).toBeNull();

    backend.state.playsFails = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Try again', ...H }));
    await waitFor(() => expect(playItems()).toHaveLength(1));
    expect(screen.queryByTestId('plays-error', H)).toBeNull();
  });

  it('AC-5: when the players of an expanded play cannot be loaded a friendly message and "Try again" are shown in that play', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha' }));
    backend.state.namesFails = 'error';
    await openCalendar();
    await openDayTab();
    await waitFor(() => expect(playItems()).toHaveLength(1));
    await fireEvent.press(playItem('t1'));
    expect(await within(dayView()).findByText(/could not load the players/i, H)).toBeTruthy();
    expect(screen.queryByText(/secret-detail|XX000/, H)).toBeNull();

    backend.state.namesFails = false;
    backend.state.names = { t1: [{ name: 'Mia Member', is_owner: false, is_external: false }] };
    await fireEvent.press(within(dayView()).getByRole('button', { name: 'Try again', ...H }));
    expect(await within(dayView()).findByText('Mia Member', H)).toBeTruthy();
  });

  it('AC-5: when only the replacements cannot be loaded the players stay and a friendly message is shown', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha' }));
    backend.state.names = { t1: [{ name: 'Mia Member', is_owner: false, is_external: false }] };
    backend.state.replacementsFails = 'reject';
    await openCalendar();
    await openDayTab();
    await waitFor(() => expect(playItems()).toHaveLength(1));
    await fireEvent.press(playItem('t1'));
    expect(await within(dayView()).findByText(/could not load the replacements/i, H)).toBeTruthy();
    expect(within(dayView()).getByText('Mia Member', H)).toBeTruthy();
    expect(screen.queryByText('(R)', H)).toBeNull();
  });
});
