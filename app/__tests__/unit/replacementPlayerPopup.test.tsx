// Developer unit tests for the REQ-83 amendment (AC-9 to AC-12 in issue #83): replacement players who are not in the team.
// Not Test Designer acceptance tests (HARD-RULES 4): they live in unit/ and may be replaced by acceptance tests later.
import { fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';

import { backend, playTeam } from '../helpers/playsMock';

jest.mock('../../src/lib/supabase', () => ({
  getSupabase: () => require('../helpers/playsMock').backend.client,
}));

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

// Today is Monday 2026-06-15. Team t1 plays on Mondays; I am NOT in it and hold a place on 06-22.
const TODAY = '2026-06-15';
const HELD = '2026-06-22';

beforeEach(() => {
  backend.reset();
  jest.useFakeTimers({ now: new Date(`${TODAY}T12:00:00`), doNotFake: [...REAL_TIMERS_KEPT] });
  backend.seed(playTeam({ id: 't1', member_ids: ['user-owner'], place: 'Alpha', court: '3' }));
  backend.state.names = { t1: [{ name: 'Olivia Owner', is_owner: true, is_external: false }] };
  backend.state.holding = [`t1|${HELD}`];
  backend.state.replacements[`t1|${HELD}`] = ['Me Myself'];
});

afterEach(() => {
  jest.useRealTimers();
});

async function openCalendar() {
  await renderRouter('./src/app', { initialUrl: '/' });
  await screen.findByRole('button', { name: 'Previous month', ...H });
  return screen.findByTestId(`day-${HELD}`, H);
}

async function openHeldPlay() {
  await openCalendar();
  await fireEvent.press(await screen.findByTestId(`day-select-${HELD}`, H));
  await within(await screen.findByTestId('day-section', H)).findByText('Olivia Owner', H);
}

describe('REQ-83: what a replacement player who is not in the team can see', () => {
  it('AC-9: the calendar shows the play I hold a place in, and no other play of that team', async () => {
    const cell = await openCalendar();
    expect(await within(cell).findByRole('button', { name: /Alpha/, ...H })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Alpha/, ...H })).toHaveLength(1);
  });

  it('AC-10: its day section lists the team players and then me with "(R)"', async () => {
    await openHeldPlay();
    expect(await screen.findByText('Me Myself', H)).toBeTruthy();
    expect(screen.getByText('(R)', H)).toBeTruthy();
    expect(backend.rpc).toHaveBeenCalledWith('play_player_names', { p_team: 't1', p_play_date: HELD });
  });

  it('AC-11: no "Call for replacement" button on a play of a team I am not in', async () => {
    await openHeldPlay();
    expect(screen.queryByRole('button', { name: 'Call for replacement', ...H })).toBeNull();
    expect(screen.getByTestId('day-section', H)).toBeTruthy();
  });
});
