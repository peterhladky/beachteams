import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import { createLanguageMock } from '../../helpers/languageMock';
import { offers } from '../../helpers/offersMock';
import { ME, playTeam } from '../../helpers/playsMock';

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/offersMock').offers.client,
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

const TODAY = '2026-06-15'; // Monday
const FUTURE = '2026-06-22';

function saveMemberLanguage(language: string) {
  mockLanguage.getMyLanguage.mockResolvedValue({ ok: true, language });
}

beforeEach(() => {
  offers.reset();
  mockLanguage.getMyLanguage.mockReset();
  jest.useFakeTimers({ now: new Date(`${TODAY}T12:00:00`), doNotFake: [...REAL_TIMERS_KEPT] });
  offers.plays.seed(playTeam({ id: 't1', member_ids: [ME, 'user-owner'], place: 'Alpha', court: '3' }));
  offers.plays.state.names = {
    t1: [
      { name: 'Olivia Owner', is_owner: true, is_external: false },
      { name: 'Zoe Extern', is_owner: false, is_external: true },
    ],
  };
  offers.plays.state.replacements[`t1|${FUTURE}`] = ['Rita Replace'];
  offers.state.players = {
    t1: [
      { user_id: 'user-owner', external_id: null, name: 'Olivia Owner', is_owner: true, is_me: false, in_offer: false },
      { user_id: ME, external_id: null, name: 'Ivan Myself', is_owner: false, is_me: true, in_offer: false },
    ],
  };
  offers.state.users = [{ id: 'u-cand-1', username: 'Carla Candidate' }];
});

afterEach(() => {
  jest.useRealTimers();
});

async function openCalendar(prev: string) {
  await renderRouter(APP_DIR, { initialUrl: '/' });
  await screen.findByRole('button', { name: prev, ...H });
}

describe('REQ-121: Slovak and English texts of the Month tab', () => {
  it('AC-8: in Slovak the hint, the block label, the tags, the empty message and the "+" button are Slovak', async () => {
    saveMemberLanguage('sk');
    await openCalendar('Predošlý mesiac');
    expect(await screen.findByText('Vyber deň a uvidíš jeho hry.', H)).toBeTruthy();
    expect(screen.queryByText('Select a day to see its plays.', H)).toBeNull();

    const cell = await screen.findByTestId(`day-${FUTURE}`, H);
    const block = await within(cell).findByRole('button', { name: 'Hra: Alpha, kurt 3, 18:00 až 19:30', ...H });
    expect(within(cell).queryByRole('button', { name: /^Play at/, ...H })).toBeNull();

    await fireEvent.press(block);
    const section = within(await screen.findByTestId('day-section', H));
    expect(await section.findByText('Rita Replace', H)).toBeTruthy();
    expect(section.getByText('(majiteľ)', H)).toBeTruthy();
    expect(section.getByText('(externý)', H)).toBeTruthy();
    expect(section.getByText('(N)', H)).toBeTruthy();
    expect(section.getByLabelText('náhrada', H)).toBeTruthy();
    expect(section.queryByText('(R)', H)).toBeNull();
    expect(section.queryByText('(owner)', H)).toBeNull();
    expect(section.getByRole('button', { name: 'Hľadať náhradu', ...H })).toBeTruthy();
    expect(section.queryByRole('button', { name: 'Call for replacement', ...H })).toBeNull();

    await fireEvent.press(screen.getByTestId('day-select-2026-06-17', H));
    expect(await screen.findByText('Tento deň nie sú žiadne hry.', H)).toBeTruthy();
    expect(screen.queryByText('No plays on this day.', H)).toBeNull();
  });

  it('AC-8: in Slovak the "+" button opens the Slovak offer form', async () => {
    saveMemberLanguage('sk');
    await openCalendar('Predošlý mesiac');
    await fireEvent.press(await screen.findByTestId(`day-select-${FUTURE}`, H));
    const plus = await screen.findByRole('button', { name: 'Hľadať náhradu', ...H });
    await fireEvent.press(plus);
    expect(await screen.findByRole('button', { name: 'Uložiť ponuku', ...H })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Ponuka náhrady', ...H })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save offer', ...H })).toBeNull();
  });

  it('AC-8: in Slovak the details of a play fail with a Slovak message', async () => {
    saveMemberLanguage('sk');
    offers.plays.state.namesFails = 'reject';
    await openCalendar('Predošlý mesiac');
    await fireEvent.press(await screen.findByTestId(`day-select-${FUTURE}`, H));
    expect(await screen.findByText('Hráčov sa nepodarilo načítať. Skús to znova.', H)).toBeTruthy();
    expect(screen.queryByText(/Could not load/, H)).toBeNull();
  });

  it('AC-8: in English the texts are English', async () => {
    saveMemberLanguage('en');
    await openCalendar('Previous month');
    expect(await screen.findByText('Select a day to see its plays.', H)).toBeTruthy();
    expect(screen.queryByText('Vyber deň a uvidíš jeho hry.', H)).toBeNull();
    const cell = await screen.findByTestId(`day-${FUTURE}`, H);
    await fireEvent.press(await within(cell).findByRole('button', { name: 'Play at Alpha court 3, 18:00 to 19:30', ...H }));
    const section = within(await screen.findByTestId('day-section', H));
    expect(await section.findByText('(R)', H)).toBeTruthy();
    expect(section.getByText('(owner)', H)).toBeTruthy();
    expect(section.getByRole('button', { name: 'Call for replacement', ...H })).toBeTruthy();
    await fireEvent.press(screen.getByTestId('day-select-2026-06-17', H));
    await waitFor(() => expect(screen.queryByText('No plays on this day.', H)).toBeTruthy());
  });
});
