import { StyleSheet } from 'react-native';
import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import { PLACE_PALETTE, placeColor } from '../../../src/lib/placeCode';
import { offers } from '../../helpers/offersMock';
import { playTeam } from '../../helpers/playsMock';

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

beforeEach(() => {
  offers.reset();
  jest.useFakeTimers({ now: new Date('2026-06-15T12:00:00'), doNotFake: [...REAL_TIMERS_KEPT] }); // a Monday
});

afterEach(() => {
  jest.useRealTimers();
});

const seed = (...teams: ReturnType<typeof playTeam>[]) => offers.plays.seed(...teams);

async function openCalendar() {
  await renderRouter(APP_DIR, { initialUrl: '/' });
  await screen.findByRole('button', { name: 'Previous month', ...H });
}

const cell = (date: string) => screen.getByTestId(`day-${date}`, H);
const blocksIn = (date: string) => within(cell(date)).queryAllByRole('button', H);
const select = (date: string) => screen.getByTestId(`day-select-${date}`, H);
const isSelected = (date: string) => select(date).props.accessibilityState?.selected === true;
const background = (node: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(node.props.style as never) as { backgroundColor?: string } | undefined)?.backgroundColor;
const letters = (node: Parameters<typeof within>[0]) =>
  within(node)
    .queryAllByText(/./, H)
    .map((n) => [n.props.children].flat().join(''));

function isInsideModal(node: { parent: unknown }): boolean {
  let n = node.parent as { type?: unknown; parent: unknown } | null;
  while (n) {
    const t = n.type as { displayName?: string; name?: string } | string | undefined;
    const name = typeof t === 'string' ? t : (t?.displayName ?? t?.name);
    if (name === 'Modal') return true;
    n = n.parent as { type?: unknown; parent: unknown } | null;
  }
  return false;
}

describe('REQ-121: coloured place blocks on the Play calendar Month tab', () => {
  it('AC-1: every play is one block in its day cell showing the first two letters of the place in capitals', async () => {
    seed(
      playTeam({ id: 't1', place: 'Drazdiak', weekday: 1 }),
      playTeam({ id: 't2', place: 'Patronka', weekday: 2 }),
    );
    await openCalendar();
    await waitFor(() => expect(blocksIn('2026-06-15')).toHaveLength(1));
    // Mondays: Drazdiak only
    for (const d of ['01', '08', '15', '22', '29']) {
      const blocks = blocksIn(`2026-06-${d}`);
      expect(blocks).toHaveLength(1);
      expect(letters(blocks[0])).toEqual(['DR']);
    }
    // Tuesdays: Patronka only
    for (const d of ['02', '09', '16', '23', '30']) {
      const blocks = blocksIn(`2026-06-${d}`);
      expect(blocks).toHaveLength(1);
      expect(letters(blocks[0])).toEqual(['PA']);
    }
    expect(blocksIn('2026-06-17')).toHaveLength(0);
  });

  it('AC-1: spaces in the name are ignored and the letters are capitals', async () => {
    seed(playTeam({ id: 't1', place: ' d ra zdiak', weekday: 1 }));
    await openCalendar();
    await waitFor(() => expect(blocksIn('2026-06-15')).toHaveLength(1));
    expect(letters(blocksIn('2026-06-15')[0])).toEqual(['DR']);
  });

  it('AC-1: the block shows only the two letters, no court or times', async () => {
    seed(playTeam({ id: 't1', place: 'Alpha', court: '3', weekday: 1 }));
    await openCalendar();
    await waitFor(() => expect(blocksIn('2026-06-15')).toHaveLength(1));
    const text = letters(blocksIn('2026-06-15')[0]).join('|');
    expect(text).toBe('AL');
    expect(text).not.toContain('18:00');
    expect(text).not.toContain('3');
  });

  it('AC-1: a day with several plays shows one block per play', async () => {
    seed(
      playTeam({ id: 't1', place: 'Alpha', weekday: 1 }),
      playTeam({ id: 't2', place: 'Bravo', weekday: 1, start_time: '20:00:00', end_time: '21:00:00' }),
      playTeam({ id: 't3', place: 'Charlie', weekday: 1, start_time: '21:00:00', end_time: '22:00:00' }),
    );
    await openCalendar();
    await waitFor(() => expect(blocksIn('2026-06-22')).toHaveLength(3));
    expect(blocksIn('2026-06-22').map((b) => letters(b).join(''))).toEqual(
      expect.arrayContaining(['AL', 'BR', 'CH']),
    );
  });

  it('AC-1: a play is no longer a button with place text in the cell (the old text is gone)', async () => {
    seed(playTeam({ id: 't1', place: 'Alpha', court: '3', weekday: 1 }));
    await openCalendar();
    await waitFor(() => expect(blocksIn('2026-06-15')).toHaveLength(1));
    expect(within(cell('2026-06-15')).queryByText(/Alp/, H)).toBeNull();
    expect(within(cell('2026-06-15')).queryByText('18:00', H)).toBeNull();
    expect(within(cell('2026-06-15')).queryByText('19:30', H)).toBeNull();
  });

  it('AC-2: two plays of "Drazdiak" and "drazdiak " (different days and teams) have the same letters and colour', async () => {
    seed(
      playTeam({ id: 't1', place: 'Drazdiak', weekday: 1 }),
      playTeam({ id: 't2', place: 'drazdiak ', weekday: 3 }),
    );
    await openCalendar();
    await waitFor(() => expect(blocksIn('2026-06-17')).toHaveLength(1));
    const first = blocksIn('2026-06-15')[0];
    const second = blocksIn('2026-06-17')[0];
    expect(letters(first)).toEqual(['DR']);
    expect(letters(second)).toEqual(['DR']);
    expect(background(first)).toBeTruthy();
    expect(background(first)).toBe(background(second));
  });

  it('AC-2: the colour of a block comes from the 8-colour palette and follows the place name', async () => {
    seed(
      playTeam({ id: 't1', place: 'Alpha', weekday: 1 }),
      playTeam({ id: 't2', place: 'Bravo', weekday: 2 }),
    );
    await openCalendar();
    await waitFor(() => expect(blocksIn('2026-06-16')).toHaveLength(1));
    expect(PLACE_PALETTE).toHaveLength(8);
    expect(background(blocksIn('2026-06-15')[0])).toBe(placeColor('Alpha'));
    expect(background(blocksIn('2026-06-16')[0])).toBe(placeColor('Bravo'));
    expect(PLACE_PALETTE).toContain(background(blocksIn('2026-06-15')[0]));
  });

  it('AC-2: the same place has the same colour in the next month', async () => {
    seed(playTeam({ id: 't1', place: 'Alpha', weekday: 3 }));
    await openCalendar();
    await waitFor(() => expect(blocksIn('2026-06-10')).toHaveLength(1));
    const june = background(blocksIn('2026-06-10')[0]);
    await fireEvent.press(screen.getByRole('button', { name: 'Next month', ...H }));
    await waitFor(() => expect(blocksIn('2026-07-01')).toHaveLength(1));
    expect(background(blocksIn('2026-07-01')[0])).toBe(june);
  });

  it('AC-3: two different places with the same two letters get different codes in the same month', async () => {
    seed(
      playTeam({ id: 't1', place: 'Dresden', weekday: 1 }),
      playTeam({ id: 't2', place: 'Drazdiak', weekday: 2 }),
    );
    await openCalendar();
    await waitFor(() => expect(blocksIn('2026-06-16')).toHaveLength(1));
    // "Drazdiak" is first alphabetically and keeps "DR"; "Dresden" takes the next letter of its name
    expect(letters(blocksIn('2026-06-16')[0])).toEqual(['DR']);
    expect(letters(blocksIn('2026-06-15')[0])).toEqual(['DE']);
  });

  it('AC-3: when no next letter helps, the second character is a number', async () => {
    seed(
      playTeam({ id: 't1', place: 'Dd', weekday: 1 }),
      playTeam({ id: 't2', place: 'Ddd', weekday: 2 }),
    );
    await openCalendar();
    await waitFor(() => expect(blocksIn('2026-06-16')).toHaveLength(1));
    expect(letters(blocksIn('2026-06-15')[0])).toEqual(['DD']);
    expect(letters(blocksIn('2026-06-16')[0])).toEqual(['D2']);
  });

  it('AC-4: the accessible label of a block names the place, court, start and end time', async () => {
    seed(playTeam({ id: 't1', place: 'Alpha', court: '3', start_time: '18:00:00', end_time: '19:30:00', weekday: 1 }));
    await openCalendar();
    expect(
      await within(cell('2026-06-15')).findByRole('button', { name: 'Play at Alpha court 3, 18:00 to 19:30', ...H }),
    ).toBeTruthy();
  });

  it('AC-4: tapping a block selects its day (marked as selected), opens no pop-up and does not show the Day tab', async () => {
    seed(playTeam({ id: 't1', place: 'Alpha', weekday: 1 }));
    offers.plays.state.names = { t1: [{ name: 'Olivia Owner', is_owner: true, is_external: false }] };
    await openCalendar();
    await waitFor(() => expect(blocksIn('2026-06-15')).toHaveLength(1));
    expect(isSelected('2026-06-15')).toBe(false);

    await fireEvent.press(blocksIn('2026-06-15')[0]);
    await waitFor(() => expect(isSelected('2026-06-15')).toBe(true));
    expect(isSelected('2026-06-22')).toBe(false);
    expect(screen.queryByRole('button', { name: 'Close', ...H })).toBeNull();
    expect(screen.queryByRole('header', { name: 'Players', ...H })).toBeNull();
    expect(screen.queryByTestId('day-view', H)).toBeNull();
    expect(screen.getByRole('tab', { name: 'Month', ...H }).props.accessibilityState?.selected).toBe(true);
    expect(screen.getByRole('tab', { name: 'Day', ...H }).props.accessibilityState?.selected).toBe(false);
    // the names show up under the calendar, in the same screen
    expect(await screen.findByText('Olivia Owner', H)).toBeTruthy();
    expect(isInsideModal(screen.getByTestId('day-section', H))).toBe(false);
  });

  it('AC-4: tapping any other part of a day cell selects that day, also a day without plays', async () => {
    seed(playTeam({ id: 't1', place: 'Alpha', weekday: 1 }));
    await openCalendar();
    await waitFor(() => expect(blocksIn('2026-06-15')).toHaveLength(1));

    await fireEvent.press(select('2026-06-15'));
    await waitFor(() => expect(isSelected('2026-06-15')).toBe(true));

    await fireEvent.press(select('2026-06-17')); // no plays that day
    await waitFor(() => expect(isSelected('2026-06-17')).toBe(true));
    expect(isSelected('2026-06-15')).toBe(false);
    expect(screen.queryByTestId('day-view', H)).toBeNull();
    expect(screen.getByRole('tab', { name: 'Month', ...H }).props.accessibilityState?.selected).toBe(true);
  });

  it('AC-4: the selection is marked by state, not by colour alone', async () => {
    await openCalendar();
    await fireEvent.press(select('2026-06-10'));
    await waitFor(() => expect(select('2026-06-10').props.accessibilityState).toEqual(expect.objectContaining({ selected: true })));
    expect(select('2026-06-11').props.accessibilityState?.selected ?? false).toBe(false);
  });
});
