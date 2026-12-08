import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import { backend, playTeam, SOMEONE_ELSE } from '../../helpers/playsMock';

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/playsMock').backend.client,
}));

const APP_DIR = './src/app';

// Only `Date` is faked, so the calendar's "today" is fixed while promises and timers run as usual.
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

beforeEach(() => {
  backend.reset();
  setToday('2026-06-15'); // a Monday
});

afterEach(() => {
  jest.useRealTimers();
});

const H = { hidden: true } as const;

async function openCalendar() {
  await renderRouter(APP_DIR, { initialUrl: '/' });
  await screen.findByRole('button', { name: 'Previous month', ...H });
}

const cell = (date: string) => screen.getByTestId(`day-${date}`, H);
const playsIn = (date: string) => within(cell(date)).queryAllByRole('button', H);
const monthTitle = () => String(screen.getByTestId('month-title', H).props.children);

function textOf(node: Parameters<typeof within>[0]): string {
  return within(node)
    .queryAllByText(/./, H)
    .map((n) => [n.props.children].flat().join(''))
    .join(' | ');
}

describe('REQ-73: Show my plays in a month calendar on the Play calendar tab', () => {
  it('AC-1: a month calendar is shown for the current month', async () => {
    await openCalendar();
    expect(monthTitle()).toMatch(/^June 2026$/);
    expect(backend.playsCalls()[0]).toEqual([2026, 6]);
    expect(cell('2026-06-01')).toBeTruthy();
    expect(cell('2026-06-30')).toBeTruthy();
    expect(screen.queryByTestId('day-2026-05-31', H)).toBeNull();
    expect(screen.queryByTestId('day-2026-07-01', H)).toBeNull();
  });

  it('AC-1: the current day is marked as today, not by colour alone', async () => {
    await openCalendar();
    expect(within(cell('2026-06-15')).getByLabelText(/today/i, H)).toBeTruthy();
    expect(within(cell('2026-06-16')).queryByLabelText(/today/i, H)).toBeNull();
    expect(within(cell('2026-06-14')).queryByLabelText(/today/i, H)).toBeNull();
  });

  it('AC-1: the weekday names are column headers starting with Monday', async () => {
    await openCalendar();
    const headers = screen
      .getAllByText(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/, H)
      .map((n) => String(n.props.children));
    expect(headers).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
  });

  it('AC-2: an active team of mine shows a play with place, court, start and end time on each matching weekday', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha', court: '3', start_time: '18:00:00', end_time: '19:30:00' }));
    await openCalendar();
    await screen.findByRole('button', { name: /Alpha/, ...H });
    // Mondays of June 2026: 1, 8, 15, 22, 29
    for (const d of ['01', '08', '15', '22', '29']) {
      const plays = playsIn(`2026-06-${d}`);
      expect(plays).toHaveLength(1);
      const text = textOf(plays[0]);
      expect(text).toContain('Alpha');
      expect(text).toContain('3');
      expect(text).toContain('18:00');
      expect(text).toContain('19:30');
      expect(text).not.toContain('18:00:00');
    }
    for (const d of ['02', '03', '07', '14', '30']) expect(playsIn(`2026-06-${d}`)).toHaveLength(0);
  });

  it('AC-2: two teams on the same day show two plays, each with its own place, court and times', async () => {
    backend.seed(
      playTeam({ id: 't1', place: 'Alpha', court: '3', start_time: '18:00:00', end_time: '19:30:00' }),
      playTeam({ id: 't2', place: 'Bravo', court: '7', start_time: '20:00:00', end_time: '21:15:00' }),
    );
    await openCalendar();
    await screen.findByRole('button', { name: /Alpha/, ...H });
    const plays = playsIn('2026-06-22');
    expect(plays).toHaveLength(2);
    const texts = plays.map((p) => textOf(p));
    const alpha = texts.find((t) => t.includes('Alpha')) ?? '';
    const bravo = texts.find((t) => t.includes('Bravo')) ?? '';
    expect(alpha).toContain('18:00');
    expect(alpha).toContain('19:30');
    expect(bravo).toContain('7');
    expect(bravo).toContain('20:00');
    expect(bravo).toContain('21:15');
  });

  it('AC-2: each play is a button with an accessible label naming place, court and times', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha', court: '3' }));
    await openCalendar();
    const play = await screen.findByRole('button', { name: /Alpha.*3.*18:00.*19:30/, ...H });
    expect(play).toBeTruthy();
  });

  it('AC-2: a team where I am only a player (not the owner) is shown as well', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha', member_ids: [SOMEONE_ELSE, 'user-1'] }));
    await openCalendar();
    expect(await screen.findByRole('button', { name: /Alpha/, ...H })).toBeTruthy();
  });

  it('AC-3: no play appears before the season start or after the season end', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha', season_start: '2026-06-10', season_end: '2026-06-23' }));
    await openCalendar();
    await screen.findByRole('button', { name: /Alpha/, ...H });
    expect(playsIn('2026-06-15')).toHaveLength(1);
    expect(playsIn('2026-06-22')).toHaveLength(1);
    expect(playsIn('2026-06-01')).toHaveLength(0);
    expect(playsIn('2026-06-08')).toHaveLength(0);
    expect(playsIn('2026-06-29')).toHaveLength(0);
  });

  it('AC-3: the first and the last day of the season are included', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha', season_start: '2026-06-08', season_end: '2026-06-22' }));
    await openCalendar();
    await screen.findByRole('button', { name: /Alpha/, ...H });
    expect(playsIn('2026-06-08')).toHaveLength(1);
    expect(playsIn('2026-06-22')).toHaveLength(1);
    expect(playsIn('2026-06-01')).toHaveLength(0);
    expect(playsIn('2026-06-29')).toHaveLength(0);
  });

  it('AC-4: plays of a team I am not a member of are not shown', async () => {
    backend.seed(
      playTeam({ id: 't1', place: 'Alpha' }),
      playTeam({ id: 't2', place: 'Zulu', member_ids: [SOMEONE_ELSE] }),
    );
    await openCalendar();
    await screen.findByRole('button', { name: /Alpha/, ...H });
    expect(screen.queryByText(/Zulu/, H)).toBeNull();
    expect(screen.queryByRole('button', { name: /Zulu/, ...H })).toBeNull();
  });

  it('AC-4: plays of an inactive team are not shown', async () => {
    backend.seed(
      playTeam({ id: 't1', place: 'Alpha' }),
      playTeam({ id: 't2', place: 'Yankee', active: false }),
    );
    await openCalendar();
    await screen.findByRole('button', { name: /Alpha/, ...H });
    expect(screen.queryByText(/Yankee/, H)).toBeNull();
    expect(screen.queryByRole('button', { name: /Yankee/, ...H })).toBeNull();
  });

  it('AC-5: "Next month" and "Previous month" show the neighbouring month with its plays', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha', weekday: 3 })); // Wednesdays
    await openCalendar();
    await screen.findByRole('button', { name: /Alpha/, ...H });
    expect(playsIn('2026-06-03')).toHaveLength(1);

    await fireEvent.press(screen.getByRole('button', { name: 'Next month', ...H }));
    await waitFor(() => expect(monthTitle()).toBe('July 2026'));
    await waitFor(() => expect(playsIn('2026-07-01')).toHaveLength(1)); // Wednesday
    expect(playsIn('2026-07-08')).toHaveLength(1);
    expect(screen.queryByTestId('day-2026-06-03', H)).toBeNull();
    expect(backend.playsCalls().at(-1)).toEqual([2026, 7]);

    await fireEvent.press(screen.getByRole('button', { name: 'Previous month', ...H }));
    await fireEvent.press(screen.getByRole('button', { name: 'Previous month', ...H }));
    await waitFor(() => expect(monthTitle()).toBe('May 2026'));
    await waitFor(() => expect(playsIn('2026-05-06')).toHaveLength(1)); // Wednesday, season starts 2026-05-01
    expect(backend.playsCalls().at(-1)).toEqual([2026, 5]);
  });

  it('AC-5: next month from December goes to January of the next year', async () => {
    setToday('2026-12-10');
    backend.seed(playTeam({ id: 't1', place: 'Alpha', weekday: 4, season_start: '2026-01-01', season_end: '2027-12-31' }));
    await openCalendar();
    expect(monthTitle()).toBe('December 2026');
    await fireEvent.press(screen.getByRole('button', { name: 'Next month', ...H }));
    await waitFor(() => expect(monthTitle()).toBe('January 2027'));
    await waitFor(() => expect(playsIn('2027-01-07')).toHaveLength(1)); // Thursday
    expect(backend.playsCalls().at(-1)).toEqual([2027, 1]);
  });

  it('AC-5: previous month from January goes to December of the previous year', async () => {
    setToday('2026-01-15');
    backend.seed(playTeam({ id: 't1', place: 'Alpha', weekday: 2, season_start: '2025-01-01', season_end: '2026-12-31' }));
    await openCalendar();
    expect(monthTitle()).toBe('January 2026');
    await fireEvent.press(screen.getByRole('button', { name: 'Previous month', ...H }));
    await waitFor(() => expect(monthTitle()).toBe('December 2025'));
    await waitFor(() => expect(playsIn('2025-12-02')).toHaveLength(1)); // Tuesday
    expect(backend.playsCalls().at(-1)).toEqual([2025, 12]);
  });

  it('AC-6: tapping a play opens a pop-up listing the names of the players of that team, and it can be closed', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha' }), playTeam({ id: 't2', place: 'Bravo', start_time: '20:00:00', end_time: '21:00:00' }));
    backend.state.names = {
      t1: [
        { name: 'olivia', is_owner: true, is_external: false },
        { name: 'adam', is_owner: false, is_external: false },
        { name: 'Zoe Extern', is_owner: false, is_external: true },
      ],
      t2: [{ name: 'Bruno', is_owner: true, is_external: false }],
    };
    await openCalendar();
    await screen.findByRole('button', { name: /Alpha/, ...H });

    await fireEvent.press(within(cell('2026-06-15')).getByRole('button', { name: /Alpha/, ...H }));
    expect(await screen.findByText('olivia', H)).toBeTruthy();
    expect(screen.getByText('adam', H)).toBeTruthy();
    expect(screen.getByText('Zoe Extern', H)).toBeTruthy();
    expect(screen.queryByText('Bruno', H)).toBeNull();
    expect(backend.rpc).toHaveBeenCalledWith('play_player_names', { p_team: 't1' });

    await fireEvent.press(screen.getByRole('button', { name: 'Close', ...H }));
    await waitFor(() => expect(screen.queryByText('olivia', H)).toBeNull());
    expect(screen.queryByRole('button', { name: 'Close', ...H })).toBeNull();

    // the other team's play opens its own list
    await fireEvent.press(within(cell('2026-06-15')).getByRole('button', { name: /Bravo/, ...H }));
    expect(await screen.findByText('Bruno', H)).toBeTruthy();
    expect(screen.queryByText('olivia', H)).toBeNull();
  });

  it('AC-6: when the names cannot be loaded the pop-up shows a friendly message and can still be closed', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha' }));
    backend.state.namesFails = 'reject';
    await openCalendar();
    await fireEvent.press(await screen.findByRole('button', { name: /Alpha/, ...H }));
    expect(await screen.findByRole('button', { name: 'Close', ...H })).toBeTruthy();
    expect(await screen.findByText(/could not load/i, H)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Close', ...H }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Close', ...H })).toBeNull());
  });

  it('AC-6: no table with contact details is read for the pop-up', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha' }));
    backend.state.names = { t1: [{ name: 'Zoe Extern', is_owner: false, is_external: true }] };
    await openCalendar();
    await fireEvent.press(await screen.findByRole('button', { name: /Alpha/, ...H }));
    await screen.findByText('Zoe Extern', H);
    expect(backend.from).not.toHaveBeenCalled();
  });

  it('AC-7: with no plays in the shown month the calendar is still shown with a friendly message', async () => {
    await openCalendar();
    expect(await screen.findByText(/no plays this month/i, H)).toBeTruthy();
    expect(monthTitle()).toBe('June 2026');
    expect(cell('2026-06-15')).toBeTruthy();
    expect(screen.queryByTestId('plays-error', H)).toBeNull();
  });

  it('AC-7: the message follows the shown month', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha', season_start: '2026-07-01', season_end: '2026-07-31' }));
    await openCalendar();
    expect(await screen.findByText(/no plays this month/i, H)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Next month', ...H }));
    await screen.findByRole('button', { name: /Alpha/, ...H });
    expect(screen.queryByText(/no plays this month/i, H)).toBeNull();
  });

  it('AC-8: while the plays are loading a loading indicator is shown', async () => {
    let release: () => void = () => undefined;
    backend.state.playsGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    backend.seed(playTeam({ id: 't1', place: 'Alpha' }));
    await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(await screen.findByLabelText(/loading/i, H)).toBeTruthy();
    expect(screen.queryByText(/no plays this month/i, H)).toBeNull();
    release();
    await screen.findByRole('button', { name: /Alpha/, ...H });
    expect(screen.queryByLabelText(/loading/i, H)).toBeNull();
  });

  it('AC-8: when loading fails a friendly error and "Try again" are shown; pressing it loads the plays again', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha' }));
    backend.state.playsFails = 'reject';
    await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(await screen.findByTestId('plays-error', H)).toBeTruthy();
    expect(screen.queryByText(/secret-detail/, H)).toBeNull();
    expect(screen.queryByText(/no plays this month/i, H)).toBeNull();
    const callsBefore = backend.playsCalls().length;

    backend.state.playsFails = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Try again', ...H }));
    expect(await screen.findByRole('button', { name: /Alpha/, ...H })).toBeTruthy();
    expect(screen.queryByTestId('plays-error', H)).toBeNull();
    expect(backend.playsCalls().length).toBe(callsBefore + 1);
    expect(backend.playsCalls().at(-1)).toEqual([2026, 6]);
  });

  it('AC-8: a server error shows the same friendly error without internal details', async () => {
    backend.state.playsFails = 'error';
    await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(await screen.findByTestId('plays-error', H)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again', ...H })).toBeTruthy();
    expect(screen.queryByText(/secret-detail|XX000/, H)).toBeNull();
  });

  it('AC-8: the month buttons still work after an error', async () => {
    backend.state.playsFails = 'reject';
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await screen.findByTestId('plays-error', H);
    backend.state.playsFails = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Next month', ...H }));
    await waitFor(() => expect(monthTitle()).toBe('July 2026'));
    await waitFor(() => expect(screen.queryByTestId('plays-error', H)).toBeNull());
  });
});
