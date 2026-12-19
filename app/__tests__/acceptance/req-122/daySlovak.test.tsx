import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { createLanguageMock } from '../../helpers/languageMock';
import { backend, playTeam } from '../../helpers/playsMock';

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/playsMock').backend.client,
}));

const mockLanguage = createLanguageMock();
jest.mock('../../../src/services/profile', () => ({
  getMyLanguage: (userId: string) => mockLanguage.getMyLanguage(userId),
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
  backend.reset();
  jest.useFakeTimers({ now: new Date('2026-06-15T12:00:00'), doNotFake: [...REAL_TIMERS_KEPT] });
});

afterEach(() => {
  jest.useRealTimers();
});

describe('REQ-122: Month/Day tabs follow the saved language', () => {
  it('AC-1: with Slovak saved the tabs are "Mesiac" and "Deň"', async () => {
    mockLanguage.getMyLanguage.mockResolvedValue({ ok: true, language: 'sk' });
    await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(await screen.findByRole('tab', { name: 'Mesiac', ...H })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Deň', ...H })).toBeTruthy();
    expect(screen.queryByRole('tab', { name: 'Month', ...H })).toBeNull();
  });

  // REQ-132 removed the "Predošlý deň" / "Nasledujúci deň" buttons (the agenda scrolls instead).
  it('AC-8: with Slovak saved the day view has no "Previous day" / "Next day" buttons in either language', async () => {
    mockLanguage.getMyLanguage.mockResolvedValue({ ok: true, language: 'sk' });
    backend.seed(playTeam({ id: 't1', place: 'Alpha' }));
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await fireEvent.press(await screen.findByRole('tab', { name: 'Deň', ...H }));
    await waitFor(() => expect(screen.getByTestId('day-view', H)).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Predošlý deň', ...H })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Nasledujúci deň', ...H })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next day', ...H })).toBeNull();
  });
});
