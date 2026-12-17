import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { backend, ME, playTeam } from '../../helpers/playsMock';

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

const H = { hidden: true } as const;

// Today is Monday 2026-06-15. The team plays every Monday: 06-08 is past, 06-15 today, 06-22 future.
const PAST = '2026-06-08';
const TODAY = '2026-06-15';
const FUTURE = '2026-06-22';

beforeEach(() => {
  backend.reset();
  jest.useFakeTimers({ now: new Date(`${TODAY}T12:00:00`), doNotFake: [...REAL_TIMERS_KEPT] });
  backend.seed(playTeam({ id: 't1', member_ids: [ME, 'user-owner'], place: 'Alpha', court: '3' }));
  backend.state.names = {
    t1: [
      { name: 'Olivia Owner', is_owner: true, is_external: false },
      { name: 'Mia Member', is_owner: false, is_external: false },
    ],
  };
});

afterEach(() => {
  jest.useRealTimers();
});

async function openPopup(date: string) {
  await renderRouter(APP_DIR, { initialUrl: '/' });
  await screen.findByRole('button', { name: 'Previous month', ...H });
  // REQ-121: selecting the day shows its plays in the section under the calendar (no pop-up)
  await fireEvent.press(await screen.findByTestId(`day-select-${date}`, H));
  await screen.findByText('Mia Member', H); // team players are loaded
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

const replacementCalls = () => backend.rpc.mock.calls.filter(([n]) => n === 'play_replacements');

describe('REQ-83: Show accepted replacement players in the play pop-up', () => {
  it('AC-1: each member holding a place is listed with "(R)" before the display name, after the team players', async () => {
    backend.state.replacements[`t1|${FUTURE}`] = ['Rita Replace', 'Ralf Relief'];
    await openPopup(FUTURE);
    expect(await screen.findByText('Rita Replace', H)).toBeTruthy();
    expect(screen.getByText('Ralf Relief', H)).toBeTruthy();
    expect(screen.getAllByText('(R)', H)).toHaveLength(2);
    expect(backend.rpc).toHaveBeenCalledWith('play_replacements', { p_team: 't1', p_play_date: FUTURE });

    const t = texts();
    const at = (s: string) => t.indexOf(s);
    expect(at('Olivia Owner')).toBeGreaterThanOrEqual(0);
    // team players first, then each marker directly before its name
    expect(at('(R)')).toBeGreaterThan(at('Mia Member'));
    expect(at('(R)')).toBeGreaterThan(at('Olivia Owner'));
    expect(t[at('Rita Replace') - 1]).toBe('(R)');
    expect(t[at('Ralf Relief') - 1]).toBe('(R)');
    // the team players carry no marker
    expect(t[at('Mia Member') - 1]).not.toBe('(R)');
    expect(t[at('Olivia Owner') - 1]).not.toBe('(R)');
  });

  it('AC-1: only the replacements of the opened play (its date) are listed', async () => {
    backend.state.replacements[`t1|${FUTURE}`] = ['Rita Replace'];
    backend.state.replacements[`t1|${TODAY}`] = ['Tina Today'];
    await openPopup(TODAY);
    expect(await screen.findByText('Tina Today', H)).toBeTruthy();
    expect(screen.queryByText('Rita Replace', H)).toBeNull();
    expect(backend.rpc).toHaveBeenCalledWith('play_replacements', { p_team: 't1', p_play_date: TODAY });
  });

  it('AC-2: no one holds a place: no "(R)" entry and no places count', async () => {
    await openPopup(FUTURE);
    await waitFor(() => expect(replacementCalls()).toHaveLength(1));
    expect(replacementCalls()[0][1]).toEqual({ p_team: 't1', p_play_date: FUTURE });
    expect(screen.queryByText(/\(R\)/, H)).toBeNull();
    expect(screen.queryByText(/\d+\s*of\s*\d+/i, H)).toBeNull();
    expect(screen.queryByText(/places?\b/i, H)).toBeNull();
    expect(screen.getByTestId('day-section', H)).toBeTruthy(); // REQ-121: section instead of pop-up
  });

  it('AC-3: for each replacement only the display name and "(R)" are shown', async () => {
    backend.state.replacements[`t1|${FUTURE}`] = ['Rita Replace'];
    await openPopup(FUTURE);
    await screen.findByText('Rita Replace', H);
    const t = texts();
    expect(t[t.indexOf('Rita Replace') - 1]).toBe('(R)');
    const all = t.join('|');
    expect(all).not.toMatch(/@/);
    expect(all).not.toMatch(/e-?mail|contact|charge|phone|instead of|replaced/i);
    expect(screen.queryByText(/€|\$|\beur\b/i, H)).toBeNull();
    // no table is read directly: only the function is called
    // REQ-45: only the member's own language read (profile_private) is allowed.
    expect(backend.from.mock.calls.filter(([table]) => table !== 'profile_private')).toHaveLength(0);
  });

  it('AC-4: a person who is no longer returned (took the application back) is not listed', async () => {
    backend.state.replacements[`t1|${FUTURE}`] = ['Rita Replace'];
    await openPopup(FUTURE);
    await screen.findByText('Rita Replace', H);
    await fireEvent.press(screen.getByTestId(`day-select-${TODAY}`, H)); // REQ-121: another day hides the details
    await waitFor(() => expect(screen.queryByText('Rita Replace', H)).toBeNull());

    backend.state.replacements[`t1|${FUTURE}`] = []; // she took the application back
    await fireEvent.press(await screen.findByTestId(`day-select-${FUTURE}`, H));
    await screen.findByText('Mia Member', H);
    // REQ-121: the selected day's plays (TODAY also has one) load their details too; count only FUTURE.
    await waitFor(() =>
      expect(replacementCalls().filter(([, a]) => (a as { p_play_date: string }).p_play_date === FUTURE)).toHaveLength(2),
    );
    expect(screen.queryByText('Rita Replace', H)).toBeNull();
    expect(screen.queryByText('(R)', H)).toBeNull();
  });

  it('AC-5: a play on a past date lists its replacements like a future play', async () => {
    backend.state.replacements[`t1|${PAST}`] = ['Paula Past'];
    await openPopup(PAST);
    expect(await screen.findByText('Paula Past', H)).toBeTruthy();
    const t = texts();
    expect(t[t.indexOf('Paula Past') - 1]).toBe('(R)');
    expect(backend.rpc).toHaveBeenCalledWith('play_replacements', { p_team: 't1', p_play_date: PAST });
  });

  it('AC-6: a member of the team sees the replacements of its play', async () => {
    backend.state.replacements[`t1|${TODAY}`] = ['Tina Today'];
    await openPopup(TODAY);
    expect(await screen.findByText('Tina Today', H)).toBeTruthy();
  });

  it('AC-7: when the replacements cannot be loaded the team players stay, a friendly message is shown and Close works', async () => {
    backend.state.replacementsFails = 'reject';
    await openPopup(FUTURE);
    expect(await screen.findByText(/could not load the replacements/i, H)).toBeTruthy();
    expect(screen.getByText('Olivia Owner', H)).toBeTruthy();
    expect(screen.getByText('Mia Member', H)).toBeTruthy();
    expect(screen.queryByText(/\(R\)/, H)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Close', ...H })).toBeNull(); // REQ-121: no pop-up to close
  });

  it('AC-7: a server error shows no server details', async () => {
    backend.state.replacementsFails = 'error';
    await openPopup(FUTURE);
    expect(await screen.findByText(/could not load the replacements/i, H)).toBeTruthy();
    expect(screen.queryByText(/secret-detail|XX000|internal/i, H)).toBeNull();
    expect(screen.getByText('Mia Member', H)).toBeTruthy();
  });

  it('AC-8: "(R)" is announced as "replacement" for every entry', async () => {
    backend.state.replacements[`t1|${FUTURE}`] = ['Rita Replace', 'Ralf Relief'];
    await openPopup(FUTURE);
    await screen.findByText('Rita Replace', H);
    expect(screen.getAllByLabelText('replacement', H)).toHaveLength(2);
    expect(screen.getAllByText('(R)', H)[0].props.accessibilityLabel).toBe('replacement');
  });
});
