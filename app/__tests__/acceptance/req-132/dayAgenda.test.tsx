import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { StyleSheet } from 'react-native';

import {
  agendaDay,
  agendaList,
  agendaTitle,
  dayView,
  H,
  heading,
  isConsecutive,
  isSelected,
  loadedDates,
  monthTitle,
  setToday,
  tab,
  textOf,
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
  await screen.findByTestId('day-view', H);
  await screen.findByTestId('agenda-list', H);
}

const playRows = (date: string) => agendaDay(date).queryAllByTestId(/^day-play-/, H);
const row = (date: string, teamId: string) => agendaDay(date).getByTestId(`day-play-${teamId}`, H);
const expanded = (date: string, teamId: string) => row(date, teamId).props.accessibilityState?.expanded === true;

describe('REQ-132: Play calendar Day tab as a scrolling agenda', () => {
  // ------------------------------------------------------------------ AC-1
  it('AC-1: the Day tab is a vertical list of consecutive calendar days in date order, starting on today when no day is selected', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha' }));
    await openCalendar();
    await openDayTab();
    expect(isSelected('Day')).toBe(true);
    expect(dayView()).toBeTruthy();
    expect(agendaList()).toBeTruthy();
    const dates = loadedDates();
    expect(dates).toContain('2026-06-15');
    expect(dates.length).toBeGreaterThan(1);
    expect(isConsecutive(dates)).toBe(true);
    expect([...dates].sort()).toEqual(dates);
    expect(new Set(dates).size).toBe(dates.length);
    // the start day is shown with a heading
    expect(heading('2026-06-15')).toBeTruthy();
  });

  it('AC-1: every day has a heading (header role) with weekday, day and month', async () => {
    await openCalendar();
    await openDayTab();
    const h = heading('2026-06-15');
    expect(h.props.accessibilityRole).toBe('header');
    const text = textOf(h) || [h.props.children].flat().join('');
    expect(text).toMatch(/Monday/);
    expect(text).toMatch(/\b15\b/);
    expect(text).toMatch(/June/);
    // the following day (also shown right away) is Tuesday 16 June
    const next = heading('2026-06-16');
    const nextText = textOf(next) || [next.props.children].flat().join('');
    expect(nextText).toMatch(/Tuesday/);
    expect(nextText).toMatch(/\b16\b/);
    expect(nextText).toMatch(/June/);
  });

  it('AC-1: days before the start day are part of the list (reachable by scrolling up) and there are no "Previous day" / "Next day" buttons', async () => {
    await openCalendar();
    await openDayTab();
    expect(loadedDates()).toContain('2026-06-14');
    expect(loadedDates()).toContain('2026-06-01');
    expect(screen.queryByRole('button', { name: 'Previous day', ...H })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next day', ...H })).toBeNull();
    expect(screen.queryByTestId('day-title', H)).toBeNull();
  });

  // ------------------------------------------------------------------ AC-2
  it('AC-2: plays of a day are listed under its heading ordered by start time, then end time, each with place, court and HH:MM times', async () => {
    backend.seed(
      playTeam({ id: 't1', place: 'Alpha', court: '3', start_time: '18:00:00', end_time: '19:30:00' }),
      playTeam({ id: 't2', place: 'Bravo', court: '7', start_time: '09:05:00', end_time: '10:15:00' }),
      playTeam({ id: 't3', place: 'Charlie', court: '5', start_time: '18:00:00', end_time: '18:45:00' }),
    );
    await openCalendar();
    await openDayTab();
    await waitFor(() => expect(playRows('2026-06-15')).toHaveLength(3));
    expect(playRows('2026-06-15').map((n) => String(n.props.testID))).toEqual([
      'day-play-t2',
      'day-play-t3',
      'day-play-t1',
    ]);
    const bravo = textOf(row('2026-06-15', 't2'));
    expect(bravo).toContain('Bravo');
    expect(bravo).toContain('7');
    expect(bravo).toContain('09:05');
    expect(bravo).toContain('10:15');
    expect(bravo).not.toContain('09:05:00');
    const alpha = textOf(row('2026-06-15', 't1'));
    expect(alpha).toContain('Alpha');
    expect(alpha).toContain('3');
    expect(alpha).toContain('18:00');
    expect(alpha).toContain('19:30');
    expect(textOf(row('2026-06-15', 't3'))).toContain('18:45');
  });

  it('AC-2: each day lists only its own plays', async () => {
    backend.seed(
      playTeam({ id: 't1', place: 'Alpha', weekday: 1 }),
      playTeam({ id: 't2', place: 'Bravo', weekday: 2 }),
    );
    await openCalendar();
    await openDayTab();
    await waitFor(() => expect(playRows('2026-06-15')).toHaveLength(1));
    expect(playRows('2026-06-16')).toHaveLength(1);
    expect(agendaDay('2026-06-15').queryByText(/Bravo/, H)).toBeNull();
    expect(agendaDay('2026-06-16').queryByText(/Alpha/, H)).toBeNull();
    expect(agendaDay('2026-06-16').getAllByText(/Bravo/, H).length).toBeGreaterThan(0);
  });

  it('AC-2: a day without plays shows "No plays for this day." under its heading', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha', weekday: 2 })); // Tuesdays; Monday 15 is empty
    await openCalendar();
    await openDayTab();
    expect(await agendaDay('2026-06-15').findByText('No plays for this day.', H)).toBeTruthy();
    expect(playRows('2026-06-15')).toHaveLength(0);
    expect(agendaDay('2026-06-16').queryByText('No plays for this day.', H)).toBeNull();
    expect(playRows('2026-06-16')).toHaveLength(1);
    expect(heading('2026-06-15')).toBeTruthy(); // the empty day keeps its heading
  });

  // ------------------------------------------------------------------ AC-5 (title basics)
  it('AC-5: the title is centred and shows the month and year of the day at the top, in the style of the Month tab title', async () => {
    await openCalendar();
    const monthStyle = StyleSheet.flatten(screen.getByTestId('month-title', H).props.style);
    await openDayTab();
    expect(agendaTitle()).toBe('June 2026');
    const style = StyleSheet.flatten(screen.getByTestId('agenda-title', H).props.style);
    expect(style.textAlign).toBe('center');
    expect(style.fontSize).toBe(monthStyle.fontSize);
    expect(style.fontWeight).toBe(monthStyle.fontWeight);
    expect(style.color).toBe(monthStyle.color);
    expect(screen.getByTestId('agenda-title', H).props.accessibilityRole).toBe('header');
  });

  // ------------------------------------------------------------------ AC-6
  it('AC-6: a day tapped in the Month tab is the first day of the agenda, and the title shows its month', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha', weekday: 3 })); // Wednesdays
    await openCalendar();
    await fireEvent.press(screen.getByRole('button', { name: 'Next month', ...H }));
    await waitFor(() => expect(monthTitle()).toBe('July 2026'));
    await fireEvent.press(await screen.findByTestId('day-select-2026-07-08', H));
    await screen.findByTestId('day-section', H);
    await openDayTab();
    expect(heading('2026-07-08')).toBeTruthy();
    expect(loadedDates()).toContain('2026-07-08');
    expect(isConsecutive(loadedDates())).toBe(true);
    expect(agendaTitle()).toBe('July 2026');
    await waitFor(() => expect(playRows('2026-07-08')).toHaveLength(1));
  });

  it('AC-6: with the selected day in another month, that month is loaded first', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha', weekday: 3 }));
    await openCalendar();
    await fireEvent.press(screen.getByRole('button', { name: 'Next month', ...H }));
    await waitFor(() => expect(monthTitle()).toBe('July 2026'));
    await fireEvent.press(await screen.findByTestId('day-select-2026-07-08', H));
    await screen.findByTestId('day-section', H);
    backend.rpc.mockClear();
    await openDayTab();
    await waitFor(() => expect(playRows('2026-07-08')).toHaveLength(1));
    expect(backend.playsCalls()[0]).toEqual([2026, 7]);
  });

  it('AC-6: with a day selected on the Month tab, going back and opening the Day tab again keeps that day at the start', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha', weekday: 3 }));
    await openCalendar();
    await fireEvent.press(await screen.findByTestId('day-select-2026-06-10', H));
    await screen.findByTestId('day-section', H);
    await openDayTab();
    expect(heading('2026-06-10')).toBeTruthy();
    await fireEvent.press(tab('Month'));
    await waitFor(() => expect(monthTitle()).toBe('June 2026'));
    await openDayTab();
    expect(heading('2026-06-10')).toBeTruthy();
    await waitFor(() => expect(playRows('2026-06-10')).toHaveLength(1));
  });

  it('AC-6: with no day selected the agenda is positioned on today', async () => {
    await openCalendar();
    await openDayTab();
    expect(heading('2026-06-15')).toBeTruthy();
    expect(agendaTitle()).toBe('June 2026');
  });

  // ------------------------------------------------------------------ AC-7
  it('AC-7: tapping a play expands it inline (no pop-up) with the team players, tags and then the replacements as "(R)" + name', async () => {
    backend.seed(
      playTeam({ id: 't1', place: 'Alpha' }),
      playTeam({ id: 't2', place: 'Bravo', start_time: '20:00:00', end_time: '21:00:00' }),
    );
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
    await waitFor(() => expect(playRows('2026-06-15')).toHaveLength(2));
    expect(expanded('2026-06-15', 't1')).toBe(false);
    expect(agendaDay('2026-06-15').queryByText('Mia Member', H)).toBeNull();
    expect(backend.rpc).not.toHaveBeenCalledWith('play_player_names', expect.anything());

    await fireEvent.press(row('2026-06-15', 't1'));
    expect(await agendaDay('2026-06-15').findByText('Mia Member', H)).toBeTruthy();
    expect(await agendaDay('2026-06-15').findByText('Rita Replace', H)).toBeTruthy();
    expect(expanded('2026-06-15', 't1')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Close', ...H })).toBeNull();
    expect(agendaDay('2026-06-15').queryByText('Bruno Bravo', H)).toBeNull();
    expect(backend.rpc).toHaveBeenCalledWith('play_player_names', expect.objectContaining({ p_team: 't1' }));
    expect(backend.rpc).toHaveBeenCalledWith('play_replacements', { p_team: 't1', p_play_date: '2026-06-15' });
    expect(backend.rpc).not.toHaveBeenCalledWith('play_player_names', expect.objectContaining({ p_team: 't2' }));

    const t = within(screen.getByTestId('agenda-day-2026-06-15', H))
      .queryAllByText(/./, H)
      .map((n) => [n.props.children].flat().join(''));
    const at = (s: string) => t.indexOf(s);
    expect(t.join('|')).toContain('(owner)');
    expect(t.join('|')).toContain('(external)');
    expect(t.filter((s) => s === '(R)')).toHaveLength(2);
    expect(at('(R)')).toBeGreaterThan(at('Mia Member'));
    expect(at('(R)')).toBeGreaterThan(at('Zoe Extern'));
    expect(t[at('Rita Replace') - 1]).toBe('(R)');
    expect(t[at('Ralf Relief') - 1]).toBe('(R)');
    expect(t[at('Mia Member') - 1]).not.toBe('(R)');
    expect(agendaDay('2026-06-15').getAllByLabelText('replacement', H)).toHaveLength(2);
  });

  it('AC-7: tapping the open play collapses it', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha' }));
    backend.state.names = { t1: [{ name: 'Mia Member', is_owner: false, is_external: false }] };
    await openCalendar();
    await openDayTab();
    await waitFor(() => expect(playRows('2026-06-15')).toHaveLength(1));
    await fireEvent.press(row('2026-06-15', 't1'));
    await agendaDay('2026-06-15').findByText('Mia Member', H);
    await fireEvent.press(row('2026-06-15', 't1'));
    await waitFor(() => expect(agendaDay('2026-06-15').queryByText('Mia Member', H)).toBeNull());
    expect(expanded('2026-06-15', 't1')).toBe(false);
  });

  it('AC-7: tapping another play collapses the first, even when it is on another day, so only one is open', async () => {
    backend.seed(
      playTeam({ id: 't1', place: 'Alpha', weekday: 1 }),
      playTeam({ id: 't2', place: 'Bravo', weekday: 1, start_time: '20:00:00', end_time: '21:00:00' }),
      playTeam({ id: 't3', place: 'Charlie', weekday: 2 }),
    );
    backend.state.names = {
      t1: [{ name: 'Mia Member', is_owner: false, is_external: false }],
      t2: [{ name: 'Bruno Bravo', is_owner: false, is_external: false }],
      t3: [{ name: 'Carla Charlie', is_owner: false, is_external: false }],
    };
    await openCalendar();
    await openDayTab();
    await waitFor(() => expect(playRows('2026-06-15')).toHaveLength(2));
    await waitFor(() => expect(playRows('2026-06-16')).toHaveLength(1));

    await fireEvent.press(row('2026-06-15', 't1'));
    await agendaDay('2026-06-15').findByText('Mia Member', H);
    await fireEvent.press(row('2026-06-15', 't2'));
    await agendaDay('2026-06-15').findByText('Bruno Bravo', H);
    expect(expanded('2026-06-15', 't2')).toBe(true);
    expect(expanded('2026-06-15', 't1')).toBe(false);
    expect(agendaDay('2026-06-15').queryByText('Mia Member', H)).toBeNull();

    await fireEvent.press(row('2026-06-16', 't3'));
    await agendaDay('2026-06-16').findByText('Carla Charlie', H);
    expect(expanded('2026-06-16', 't3')).toBe(true);
    expect(expanded('2026-06-15', 't2')).toBe(false);
    expect(agendaDay('2026-06-15').queryByText('Bruno Bravo', H)).toBeNull();
  });

  it('AC-7: only name data is read, through the existing functions (no tables, no contact details)', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha' }));
    backend.state.names = { t1: [{ name: 'Mia Member', is_owner: false, is_external: false }] };
    backend.state.replacements['t1|2026-06-15'] = ['Rita Replace'];
    await openCalendar();
    await openDayTab();
    await waitFor(() => expect(playRows('2026-06-15')).toHaveLength(1));
    await fireEvent.press(row('2026-06-15', 't1'));
    await agendaDay('2026-06-15').findByText('Rita Replace', H);
    const all = textOf(dayView());
    expect(all).not.toMatch(/@/);
    expect(all).not.toMatch(/e-?mail|charge|phone/i);
    expect(backend.from.mock.calls.filter(([table]) => table !== 'profile_private')).toHaveLength(0);
  });

  it('AC-7: when the players of an expanded play cannot be loaded a friendly message and "Try again" are shown in that play', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha' }));
    backend.state.namesFails = 'error';
    await openCalendar();
    await openDayTab();
    await waitFor(() => expect(playRows('2026-06-15')).toHaveLength(1));
    await fireEvent.press(row('2026-06-15', 't1'));
    expect(await agendaDay('2026-06-15').findByText(/could not load the players/i, H)).toBeTruthy();
    expect(screen.queryByText(/secret-detail|XX000/, H)).toBeNull();

    backend.state.namesFails = false;
    backend.state.names = { t1: [{ name: 'Mia Member', is_owner: false, is_external: false }] };
    await fireEvent.press(agendaDay('2026-06-15').getByRole('button', { name: 'Try again', ...H }));
    expect(await agendaDay('2026-06-15').findByText('Mia Member', H)).toBeTruthy();
  });

  it('AC-7: when only the replacements cannot be loaded the players stay and a friendly message is shown', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha' }));
    backend.state.names = { t1: [{ name: 'Mia Member', is_owner: false, is_external: false }] };
    backend.state.replacementsFails = 'reject';
    await openCalendar();
    await openDayTab();
    await waitFor(() => expect(playRows('2026-06-15')).toHaveLength(1));
    await fireEvent.press(row('2026-06-15', 't1'));
    expect(await agendaDay('2026-06-15').findByText(/could not load the replacements/i, H)).toBeTruthy();
    expect(agendaDay('2026-06-15').getByText('Mia Member', H)).toBeTruthy();
    expect(screen.queryByText('(R)', H)).toBeNull();
  });
});
