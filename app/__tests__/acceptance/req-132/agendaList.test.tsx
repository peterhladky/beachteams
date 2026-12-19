import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import {
  agendaDay,
  agendaTitle,
  H,
  heading,
  isConsecutive,
  loadedDates,
  monthTitle,
  reachEnd,
  reachStart,
  scrollTopTo,
  setToday,
  tab,
} from '../../helpers/agendaHelpers';
import { backend, playTeam } from '../../helpers/playsMock';

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/playsMock').backend.client,
}));

const APP_DIR = './src/app';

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

async function openDayTab() {
  await fireEvent.press(tab('Day'));
  await screen.findByTestId('agenda-list', H);
}

/** Opens the Day tab and waits until the first month is in the list. */
async function openLoadedAgenda() {
  await openCalendar();
  await openDayTab();
  await waitFor(() => expect(loadedDates()).toContain('2026-06-30'));
}

const calls = () => backend.playsCalls();
const gate = () => {
  let release: () => void = () => undefined;
  backend.state.playsGate = new Promise<void>((resolve) => {
    release = resolve;
  });
  return () => {
    backend.state.playsGate = null;
    release();
  };
};

describe('REQ-132: agenda loads months while scrolling', () => {
  // ------------------------------------------------------------------ AC-3
  it('AC-3: only the month of the start day is loaded when the Day tab opens', async () => {
    await openLoadedAgenda();
    expect(calls()).toEqual([[2026, 6]]);
    expect(loadedDates()[0]).toBe('2026-06-01');
    expect(loadedDates().at(-1)).toBe('2026-06-30');
  });

  it('AC-3: reaching the end loads the next month, one at a time, and adds its days below the loaded days', async () => {
    await openLoadedAgenda();
    const before = loadedDates();
    await reachEnd();
    await waitFor(() => expect(loadedDates()).toContain('2026-07-31'));
    expect(calls()).toEqual([
      [2026, 6],
      [2026, 7],
    ]);
    const after = loadedDates();
    expect(after.slice(0, before.length)).toEqual(before); // nothing moved or was removed
    expect(after[before.length]).toBe('2026-07-01');
    expect(isConsecutive(after)).toBe(true);
    expect(after).toHaveLength(30 + 31);
  });

  it('AC-3: reaching the start loads the previous month and adds its days above, keeping the days already loaded', async () => {
    await openLoadedAgenda();
    const before = loadedDates();
    await reachStart();
    await waitFor(() => expect(loadedDates()[0]).toBe('2026-05-01'));
    expect(calls()).toEqual([
      [2026, 6],
      [2026, 5],
    ]);
    const after = loadedDates();
    expect(after.slice(-before.length)).toEqual(before);
    expect(after).toHaveLength(31 + 30);
    expect(isConsecutive(after)).toBe(true);
  });

  it('AC-3: this repeats without a fixed limit, in both directions and across year ends', async () => {
    setToday('2026-12-20');
    await openCalendar();
    await openDayTab();
    await waitFor(() => expect(loadedDates()).toContain('2026-12-31'));
    let n = calls().length;
    for (const expected of ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31', '2027-06-30']) {
      await reachEnd();
      await waitFor(() => expect(loadedDates().at(-1)).toBe(expected));
      n += 1;
      expect(calls()).toHaveLength(n);
    }
    expect(calls().at(-1)).toEqual([2027, 6]);
    for (const expected of ['2026-11-01', '2026-10-01', '2026-09-01']) {
      await reachStart();
      await waitFor(() => expect(loadedDates()[0]).toBe(expected));
    }
    expect(calls().at(-1)).toEqual([2026, 9]);
    expect(isConsecutive(loadedDates())).toBe(true);
  });

  it('AC-3: going back before January loads December of the previous year', async () => {
    setToday('2026-01-20');
    await openCalendar();
    await openDayTab();
    await waitFor(() => expect(loadedDates()).toContain('2026-01-31'));
    await reachStart();
    await waitFor(() => expect(loadedDates()[0]).toBe('2025-12-01'));
    expect(calls().at(-1)).toEqual([2025, 12]);
    expect(isConsecutive(loadedDates())).toBe(true);
  });

  it('AC-3: a month already loading is not requested twice, and a loaded month is never requested again', async () => {
    await openLoadedAgenda();
    const release = gate();
    await reachEnd();
    await reachEnd();
    await reachEnd();
    expect(calls().filter(([, m]) => m === 7)).toHaveLength(1);
    release();
    await waitFor(() => expect(loadedDates()).toContain('2026-07-31'));
    expect(calls().filter(([, m]) => m === 7)).toHaveLength(1);
    await reachEnd();
    await waitFor(() => expect(loadedDates()).toContain('2026-08-31'));
    expect(calls()).toEqual([
      [2026, 6],
      [2026, 7],
      [2026, 8],
    ]);
  });

  it('AC-3: the days of the loaded months show their own plays (the start month still shows its plays after more months load)', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha', weekday: 1 }));
    await openLoadedAgenda();
    await waitFor(() => expect(agendaDay('2026-06-15').queryAllByTestId(/^day-play-/, H)).toHaveLength(1));
    await reachEnd();
    await waitFor(() => expect(loadedDates()).toContain('2026-07-31'));
    expect(agendaDay('2026-06-15').queryAllByTestId(/^day-play-/, H)).toHaveLength(1);
    expect(heading('2026-06-15')).toBeTruthy();
  });

  // ------------------------------------------------------------------ AC-4
  it('AC-4: while the first month loads a loading indicator labelled "Loading" is shown', async () => {
    const release = gate();
    await openCalendar();
    await fireEvent.press(tab('Day'));
    await screen.findByTestId('day-view', H);
    expect(await screen.findByLabelText(/loading/i, H)).toBeTruthy();
    expect(screen.queryByText('No plays for this day.', H)).toBeNull();
    release();
    await waitFor(() => expect(screen.queryByLabelText(/loading/i, H)).toBeNull());
    expect(heading('2026-06-15')).toBeTruthy();
  });

  it('AC-4: while a further month loads the indicator is shown and the days already loaded stay visible', async () => {
    await openLoadedAgenda();
    const release = gate();
    await reachEnd();
    expect(await screen.findByLabelText(/loading/i, H)).toBeTruthy();
    expect(heading('2026-06-15')).toBeTruthy();
    expect(loadedDates()).toContain('2026-06-30');
    release();
    await waitFor(() => expect(screen.queryByLabelText(/loading/i, H)).toBeNull());
    expect(loadedDates()).toContain('2026-07-31');
  });

  it('AC-4: while an earlier month loads the indicator is shown too', async () => {
    await openLoadedAgenda();
    const release = gate();
    await reachStart();
    expect(await screen.findByLabelText(/loading/i, H)).toBeTruthy();
    expect(heading('2026-06-15')).toBeTruthy();
    release();
    await waitFor(() => expect(screen.queryByLabelText(/loading/i, H)).toBeNull());
    expect(loadedDates()[0]).toBe('2026-05-01');
  });

  it('AC-4: when the first month fails a friendly error and "Try again" are shown, without server details; Try again loads it again', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha' }));
    backend.state.playsFails = 'error';
    await openCalendar();
    await fireEvent.press(tab('Day'));
    await screen.findByTestId('day-view', H);
    expect(await screen.findByTestId('plays-error', H)).toBeTruthy();
    expect(screen.queryByText(/secret-detail|XX000/, H)).toBeNull();
    expect(screen.queryByText('No plays for this day.', H)).toBeNull();

    backend.state.playsFails = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Try again', ...H }));
    await waitFor(() => expect(screen.queryByTestId('plays-error', H)).toBeNull());
    expect(await screen.findByTestId('agenda-day-2026-06-15', H)).toBeTruthy();
    expect(agendaDay('2026-06-15').getAllByTestId(/^day-play-/, H)).toHaveLength(1);
  });

  it('AC-4: when the next month fails the error and "Try again" are shown, the loaded days stay, and Try again loads that month again', async () => {
    await openLoadedAgenda();
    backend.state.playsFails = 'error';
    await reachEnd();
    expect(await screen.findByTestId('plays-error', H)).toBeTruthy();
    expect(screen.queryByText(/secret-detail|XX000/, H)).toBeNull();
    expect(heading('2026-06-15')).toBeTruthy();
    expect(loadedDates()).toHaveLength(30);
    expect(loadedDates()).not.toContain('2026-07-01');
    expect(screen.queryByLabelText(/loading/i, H)).toBeNull();

    // no new request while the error waits for "Try again"
    await reachEnd();
    expect(calls().filter(([, m]) => m === 7)).toHaveLength(1);

    backend.state.playsFails = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Try again', ...H }));
    await waitFor(() => expect(loadedDates()).toContain('2026-07-31'));
    expect(calls().filter(([, m]) => m === 7)).toHaveLength(2);
    expect(calls().filter(([, m]) => m === 8)).toHaveLength(0);
    expect(screen.queryByTestId('plays-error', H)).toBeNull();
    expect(heading('2026-06-15')).toBeTruthy();
  });

  it('AC-4: when an earlier month fails "Try again" loads that earlier month again', async () => {
    await openLoadedAgenda();
    backend.state.playsFails = 'reject';
    await reachStart();
    expect(await screen.findByTestId('plays-error', H)).toBeTruthy();
    expect(loadedDates()[0]).toBe('2026-06-01');
    expect(heading('2026-06-15')).toBeTruthy();

    backend.state.playsFails = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Try again', ...H }));
    await waitFor(() => expect(loadedDates()[0]).toBe('2026-05-01'));
    expect(calls().filter(([, m]) => m === 5)).toHaveLength(2);
    expect(screen.queryByTestId('plays-error', H)).toBeNull();
  });

  // ------------------------------------------------------------------ AC-5
  it('AC-5: loading more months does not change the title (it follows the day at the top, not the loaded days)', async () => {
    await openLoadedAgenda();
    await reachEnd();
    await waitFor(() => expect(loadedDates()).toContain('2026-07-31'));
    await reachStart();
    await waitFor(() => expect(loadedDates()[0]).toBe('2026-05-01'));
    expect(agendaTitle()).toBe('June 2026');
  });

  it('AC-5: when another month reaches the top the title changes to that month and year', async () => {
    await openLoadedAgenda();
    await reachEnd();
    await waitFor(() => expect(loadedDates()).toContain('2026-07-31'));
    await scrollTopTo('2026-07-03');
    await waitFor(() => expect(agendaTitle()).toBe('July 2026'));
    await scrollTopTo('2026-06-28');
    await waitFor(() => expect(agendaTitle()).toBe('June 2026'));
  });

  it('AC-5: the title follows scrolling across a year end', async () => {
    setToday('2026-12-20');
    await openCalendar();
    await openDayTab();
    await waitFor(() => expect(loadedDates()).toContain('2026-12-31'));
    await reachEnd();
    await waitFor(() => expect(loadedDates()).toContain('2027-01-31'));
    await scrollTopTo('2027-01-02');
    await waitFor(() => expect(agendaTitle()).toBe('January 2027'));
  });

  it('AC-5: after scrolling to another month, the Month tab shows that month', async () => {
    await openLoadedAgenda();
    await reachEnd();
    await waitFor(() => expect(loadedDates()).toContain('2026-07-31'));
    await scrollTopTo('2026-07-05');
    await waitFor(() => expect(agendaTitle()).toBe('July 2026'));
    await fireEvent.press(tab('Month'));
    await waitFor(() => expect(monthTitle()).toBe('July 2026'));
    expect(tab('Month').props.accessibilityState?.selected).toBe(true);
    expect(screen.queryByTestId('day-view', H)).toBeNull();
  });

  it('AC-5: from the last day of a month, scrolling into the next month and switching to Month shows the next month', async () => {
    setToday('2026-06-30');
    await openCalendar();
    await openDayTab();
    await waitFor(() => expect(loadedDates()).toContain('2026-06-30'));
    await reachEnd();
    await waitFor(() => expect(loadedDates()).toContain('2026-07-01'));
    await scrollTopTo('2026-07-01');
    await fireEvent.press(tab('Month'));
    await waitFor(() => expect(monthTitle()).toBe('July 2026'));
  });
});
