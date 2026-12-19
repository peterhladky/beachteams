import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { offers } from '../../helpers/offersMock';
import { playTeam } from '../../helpers/playsMock';
import {
  fillOf,
  guaranteedHeight,
  hasNoOldBlue,
  hasSolidVariantC,
  lookSignature,
  usesVariantC,
} from '../../helpers/buttonLook';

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
  offers.plays.seed(playTeam({ id: 't1', place: 'Slávia', court: '3', weekday: 1 }));
});

afterEach(() => {
  jest.useRealTimers();
});

async function openCalendar() {
  await renderRouter(APP_DIR, { initialUrl: '/' });
  await screen.findByRole('button', { name: 'Previous month', ...H });
}

const tab = (name: string) => screen.getByRole('tab', { name, ...H });

describe('REQ-126: New-look colours on buttons (Play calendar)', () => {
  it('AC-5: the Month and Day tabs have no old blue background and use variant C colours; names and height unchanged', async () => {
    await openCalendar();
    for (const name of ['Month', 'Day']) {
      const t = tab(name);
      expect(hasNoOldBlue(t)).toBe(true);
      expect(usesVariantC(t)).toBe(true);
      expect(guaranteedHeight(t)).toBeGreaterThanOrEqual(44);
    }
    expect(hasSolidVariantC(tab('Month'))).toBe(true); // the selected tab
    expect(screen.getByText('Month', H)).toBeTruthy();
    expect(screen.getByText('Day', H)).toBeTruthy();
  });

  it('AC-5: the previous and next month buttons have no old blue background and a solid variant C fill', async () => {
    await openCalendar();
    for (const name of ['Previous month', 'Next month']) {
      const button = screen.getByRole('button', { name, ...H });
      expect(hasNoOldBlue(button)).toBe(true);
      expect(hasSolidVariantC(button)).toBe(true);
      expect(guaranteedHeight(button)).toBeGreaterThanOrEqual(44);
    }
  });

  it('AC-5: the "+" (Call for replacement) button has no old blue background and a solid variant C fill; name and height unchanged', async () => {
    await openCalendar();
    await fireEvent.press(screen.getByTestId('day-select-2026-06-15', H));
    const plus = await screen.findByRole('button', { name: 'Call for replacement', ...H });
    expect(hasNoOldBlue(plus)).toBe(true);
    expect(hasSolidVariantC(plus)).toBe(true);
    expect(guaranteedHeight(plus)).toBeGreaterThanOrEqual(44);
    expect(screen.getByText('+', H)).toBeTruthy();
  });

  it('AC-5: on the Day tab the tabs and the "+" button have no old blue background and use variant C colours', async () => {
    await openCalendar();
    await fireEvent.press(tab('Day'));
    await screen.findByTestId('day-view', H);
    for (const name of ['Month', 'Day']) {
      const t = tab(name);
      expect(hasNoOldBlue(t)).toBe(true);
      expect(usesVariantC(t)).toBe(true);
      expect(guaranteedHeight(t)).toBeGreaterThanOrEqual(44);
    }
    expect(hasSolidVariantC(tab('Day'))).toBe(true);
    const plus = await screen.findByRole('button', { name: 'Call for replacement', ...H });
    expect(hasNoOldBlue(plus)).toBe(true);
    expect(hasSolidVariantC(plus)).toBe(true);
    expect(guaranteedHeight(plus)).toBeGreaterThanOrEqual(44);
  });

  it('AC-5: the "Try again" button of a load error has no old blue background and a solid variant C fill', async () => {
    offers.plays.state.playsFails = 'error';
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await screen.findByTestId('plays-error', H);
    const retry = screen.getByRole('button', { name: 'Try again', ...H });
    expect(hasNoOldBlue(retry)).toBe(true);
    expect(hasSolidVariantC(retry)).toBe(true);
    expect(guaranteedHeight(retry)).toBeGreaterThanOrEqual(44);
  });

  it('AC-6: the selected Month tab uses a variant C colour and differs from the not selected Day tab by more than colour', async () => {
    await openCalendar();
    const month = tab('Month');
    expect(month.props.accessibilityState?.selected).toBe(true);
    expect(hasNoOldBlue(month)).toBe(true);
    expect(hasSolidVariantC(month)).toBe(true);
    const dayLook = lookSignature(tab('Day'));
    const dayFill = fillOf(tab('Day'));
    expect(fillOf(month)).not.toBe(dayFill);
    expect(lookSignature(month)).not.toBe(dayLook);
  });

  it('AC-6: after switching, the selected Day tab uses a variant C colour and differs from the Month tab by more than colour', async () => {
    await openCalendar();
    await fireEvent.press(tab('Day'));
    await screen.findByTestId('day-view', H);
    const day = tab('Day');
    expect(day.props.accessibilityState?.selected).toBe(true);
    expect(hasNoOldBlue(day)).toBe(true);
    expect(hasSolidVariantC(day)).toBe(true);
    expect(fillOf(day)).not.toBe(fillOf(tab('Month')));
    expect(lookSignature(day)).not.toBe(lookSignature(tab('Month')));
  });
});
