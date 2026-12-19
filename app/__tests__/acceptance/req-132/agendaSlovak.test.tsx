import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { agendaDay, agendaTitle, H, loadedDates, setToday } from '../../helpers/agendaHelpers';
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

beforeEach(() => {
  backend.reset();
  setToday('2026-06-15');
  mockLanguage.getMyLanguage.mockResolvedValue({ ok: true, language: 'sk' });
});

afterEach(() => {
  jest.useRealTimers();
});

async function openDay() {
  await renderRouter(APP_DIR, { initialUrl: '/' });
  await fireEvent.press(await screen.findByRole('tab', { name: 'Deň', ...H }));
  await screen.findByTestId('agenda-list', H);
}

describe('REQ-132: the agenda follows the saved language', () => {
  it('AC-2: with Slovak saved an empty day says "Tento deň nie sú žiadne hry." and not the English text', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha', weekday: 2 }));
    await openDay();
    expect(await agendaDay('2026-06-15').findByText('Tento deň nie sú žiadne hry.', H)).toBeTruthy();
    expect(screen.queryByText('No plays for this day.', H)).toBeNull();
  });

  it('AC-1: with Slovak saved there are no "Previous day" / "Next day" buttons in either language', async () => {
    await openDay();
    expect(screen.queryByRole('button', { name: 'Predošlý deň', ...H })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Nasledujúci deň', ...H })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Previous day', ...H })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next day', ...H })).toBeNull();
  });

  it('AC-5: with Slovak saved the title shows the Slovak month name and the year', async () => {
    await openDay();
    expect(agendaTitle()).toBe('jún 2026');
  });

  it('AC-1: with Slovak saved the day heading has a Slovak weekday and month, not English', async () => {
    await openDay();
    await waitFor(() => expect(loadedDates()).toContain('2026-06-15'));
    const h = screen.getByTestId('agenda-heading-2026-06-15', H);
    const text = [h.props.children].flat().join('');
    expect(text).toMatch(/\b15\b/);
    expect(text).toMatch(/jún/);
    expect(text).not.toMatch(/Monday|June/);
  });

  it('AC-8: with Slovak saved the "+" button has the Slovak name used on the Month tab section', async () => {
    backend.seed(playTeam({ id: 't1', place: 'Alpha' }));
    await openDay();
    await waitFor(() => expect(agendaDay('2026-06-15').queryAllByTestId(/^day-play-/, H)).toHaveLength(1));
    expect(screen.queryByRole('button', { name: 'Call for replacement', ...H })).toBeNull();
    expect(agendaDay('2026-06-15').getAllByRole('button', { name: 'Hľadať náhradu', ...H })).toHaveLength(1);
  });
});
