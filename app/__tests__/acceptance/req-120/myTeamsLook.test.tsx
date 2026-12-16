import { StyleSheet } from 'react-native';
import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import type { TestInstance } from 'test-renderer';

import { createLanguageMock } from '../../helpers/languageMock';
import { guaranteedHeight, hasNoStrongFrame, verticalPadding } from '../../helpers/rowStyle';
import { backend, ME, SOMEONE_ELSE, team } from '../../helpers/teamsMock';

const APP_DIR = './src/app';
const H = { hidden: true } as const;
const OLD_BLUE = '#0033A0';

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/teamsMock').backend.client,
}));
jest.mock('@react-native-community/datetimepicker', () => require('../../helpers/teamsMock').pickerModule());

const mockLanguage = createLanguageMock();
jest.mock('../../../src/services/profile', () => ({
  getMyLanguage: (userId: string) => mockLanguage.getMyLanguage(userId),
}));

beforeEach(() => {
  backend.reset();
  backend.state.usernames = { [ME]: 'me_user', [SOMEONE_ELSE]: 'olivia' };
  mockLanguage.getMyLanguage.mockReset();
  mockLanguage.getMyLanguage.mockResolvedValue({ ok: true, language: 'en' });
});

afterEach(() => {
  jest.restoreAllMocks();
});

// Different in every value a single-match query reads.
const active = () =>
  team({ id: 'a1', place: 'Slávia', court: '3', season: 'summer', year: 2026, weekday: 1, member_ids: [ME, SOMEONE_ELSE] });
const inactive = () =>
  team({
    id: 'i1',
    place: 'Draždiak',
    court: '1',
    season: 'winter',
    year: 2025,
    weekday: 3,
    start_time: '20:00:00',
    end_time: '21:30:00',
    active: false,
  });

const styleOf = (node: TestInstance) => (StyleSheet.flatten(node.props.style) ?? {}) as Record<string, unknown>;
const rowOf = (id: string) => screen.findByTestId(`team-row-${id}`, H);

async function openMyTeams() {
  await renderRouter(APP_DIR, { initialUrl: '/my-teams' });
}

async function showInactive(name = 'Show inactive teams') {
  await fireEvent(await screen.findByRole('switch', { name, ...H }), 'valueChange', true);
}

function saveLanguage(language: string) {
  mockLanguage.getMyLanguage.mockResolvedValue({ ok: true, language });
}

/** The pressable that expands the row (its only button while collapsed). */
const rowButton = (row: TestInstance) => within(row).getByRole('button', H);

describe('REQ-120: New look: light tab bar and centred My Teams screen (My Teams)', () => {
  describe('AC-3: centred title', () => {
    it('AC-3: the title "My Teams" is horizontally centred', async () => {
      await openMyTeams();
      const title = await screen.findByRole('header', { name: 'My Teams', ...H });
      expect(styleOf(title).textAlign).toBe('center');
    });

    it('AC-3: the Slovak title "Moje tímy" is horizontally centred', async () => {
      saveLanguage('sk');
      await openMyTeams();
      const title = await screen.findByRole('header', { name: 'Moje tímy', ...H });
      expect(styleOf(title).textAlign).toBe('center');
    });
  });

  describe('AC-4: centred row texts', () => {
    it('AC-4: all texts of an active row are centred (season/year, place/court, weekday, times, players)', async () => {
      backend.seed(active());
      await openMyTeams();
      const row = within(await rowOf('a1'));
      for (const text of ['S/26', 'Slávia/3', 'Mon', '18:00 - 19:30', '2 players']) {
        expect(styleOf(row.getByText(text, H)).textAlign).toBe('center');
      }
    });

    it('AC-4: every text in the row is centred, also for an inactive row', async () => {
      backend.seed(active(), inactive());
      await openMyTeams();
      await showInactive();
      for (const id of ['a1', 'i1']) {
        const texts = within(await rowOf(id)).getAllByText(/./, H);
        expect(texts.length).toBeGreaterThanOrEqual(5);
        for (const node of texts) expect(styleOf(node).textAlign).toBe('center');
      }
    });

    it('AC-4: in Slovak the row texts are centred too', async () => {
      saveLanguage('sk');
      backend.seed(active());
      await openMyTeams();
      const row = within(await rowOf('a1'));
      const texts = row.getAllByText(/./, H);
      expect(texts.length).toBeGreaterThanOrEqual(5);
      expect(row.getByText('Po', H)).toBeTruthy();
      for (const node of texts) expect(styleOf(node).textAlign).toBe('center');
    });
  });

  describe('AC-5: inactive row', () => {
    it('AC-5: the inactive row shows no text "Inactive"', async () => {
      backend.seed(active(), inactive());
      await openMyTeams();
      await showInactive();
      const row = within(await rowOf('i1'));
      expect(row.getByText('Draždiak/1', H)).toBeTruthy();
      expect(row.queryByText(/inactive/i, H)).toBeNull();
    });

    it('AC-5: the inactive row shows no Slovak text "Neaktívny"', async () => {
      saveLanguage('sk');
      backend.seed(active(), inactive());
      await openMyTeams();
      await showInactive('Zobraziť neaktívne tímy');
      const row = within(await rowOf('i1'));
      expect(row.getByText('Draždiak/1', H)).toBeTruthy();
      expect(row.queryByText(/neakt/i, H)).toBeNull();
    });

    it('AC-5: the texts of an inactive row have a different colour from those of an active row', async () => {
      backend.seed(active(), inactive());
      await openMyTeams();
      await showInactive();
      const activeRow = within(await rowOf('a1'));
      const inactiveRow = within(await rowOf('i1'));
      const activeColor = styleOf(activeRow.getByText('Slávia/3', H)).color;
      expect(typeof activeColor).toBe('string');
      for (const text of ['Draždiak/1', 'W/25', 'Wed', '20:00 - 21:30']) {
        const color = styleOf(inactiveRow.getByText(text, H)).color;
        expect(typeof color).toBe('string');
        expect(color).not.toBe(activeColor);
      }
      expect(styleOf(inactiveRow.getByText('Wed', H)).color).not.toBe(styleOf(activeRow.getByText('Mon', H)).color);
    });

    it('AC-5: the inactive row is also told apart by font (italic), the active row is not italic', async () => {
      backend.seed(active(), inactive());
      await openMyTeams();
      await showInactive();
      expect(styleOf(within(await rowOf('i1')).getByText('Draždiak/1', H)).fontStyle).toBe('italic');
      expect(styleOf(within(await rowOf('a1')).getByText('Slávia/3', H)).fontStyle).not.toBe('italic');
    });

    it('AC-5: the accessibility label of the inactive row still says that the team is inactive', async () => {
      backend.seed(active(), inactive());
      await openMyTeams();
      await showInactive();
      expect(String(rowButton(await rowOf('i1')).props.accessibilityLabel ?? '')).toMatch(/inactive/i);
    });

    it('AC-5: the accessibility label of the inactive row says so in Slovak (neaktívny)', async () => {
      saveLanguage('sk');
      backend.seed(active(), inactive());
      await openMyTeams();
      await showInactive('Zobraziť neaktívne tímy');
      expect(String(rowButton(await rowOf('i1')).props.accessibilityLabel ?? '')).toMatch(/neaktívn/i);
    });

    it('AC-5: the label still names the team (place), so the row stays recognisable to a screen reader', async () => {
      backend.seed(inactive());
      await openMyTeams();
      await showInactive();
      expect(String(rowButton(await rowOf('i1')).props.accessibilityLabel ?? '')).toContain('Draždiak');
    });
  });

  describe('AC-6: active row', () => {
    it('AC-6: an active row has no inactive text, no italic and no inactive word in its accessibility label', async () => {
      backend.seed(active(), inactive());
      await openMyTeams();
      await showInactive();
      const row = await rowOf('a1');
      expect(within(row).queryByText(/inactive/i, H)).toBeNull();
      for (const node of within(row).getAllByText(/./, H)) expect(styleOf(node).fontStyle).not.toBe('italic');
      expect(String(rowButton(row).props.accessibilityLabel ?? '')).not.toMatch(/inactive/i);
    });

    it('AC-6: an active row in Slovak has no inactive word in its accessibility label', async () => {
      saveLanguage('sk');
      backend.seed(active());
      await openMyTeams();
      const row = await rowOf('a1');
      expect(within(row).queryByText(/neakt/i, H)).toBeNull();
      expect(String(rowButton(row).props.accessibilityLabel ?? '')).not.toMatch(/neaktívn/i);
    });
  });

  describe('AC-7: everything still works as before', () => {
    it('AC-7: the loading indicator is shown while the teams load', async () => {
      const never: Record<string, unknown> = {};
      for (const name of ['select', 'eq', 'order', 'limit', 'single', 'maybeSingle']) never[name] = () => never;
      never.then = () => undefined;
      backend.from.mockImplementationOnce(() => never as never);
      await openMyTeams();
      expect(await screen.findByLabelText('Loading your teams', H)).toBeTruthy();
    });

    it('AC-7: the empty message is shown when there are no teams', async () => {
      await openMyTeams();
      expect(await screen.findByTestId('teams-empty', H)).toBeTruthy();
    });

    it('AC-7: the error message has a working "Try again" button', async () => {
      backend.seed(active());
      backend.state.listFails = 'reject';
      await openMyTeams();
      expect(await screen.findByTestId('teams-error', H)).toBeTruthy();
      backend.state.listFails = false;
      await fireEvent.press(screen.getByRole('button', { name: 'Try again', ...H }));
      expect(await rowOf('a1')).toBeTruthy();
      expect(screen.queryByTestId('teams-error', H)).toBeNull();
    });

    it('AC-7: the Slovak empty text is shown', async () => {
      saveLanguage('sk');
      await openMyTeams();
      expect(await screen.findByTestId('teams-empty', H)).toHaveTextContent('Zoznam je prázdny.');
    });

    it('AC-7: Slovak error shows a working "Skúsiť znova" button', async () => {
      saveLanguage('sk');
      backend.seed(active());
      backend.state.listFails = 'error';
      await openMyTeams();
      expect(await screen.findByTestId('teams-error', H)).toBeTruthy();
      backend.state.listFails = false;
      await fireEvent.press(screen.getByRole('button', { name: 'Skúsiť znova', ...H }));
      expect(await rowOf('a1')).toBeTruthy();
    });

    it('AC-7: the inactive switch shows and hides inactive teams', async () => {
      backend.seed(active(), inactive());
      await openMyTeams();
      await rowOf('a1');
      expect(screen.queryByTestId('team-row-i1', H)).toBeNull();
      await showInactive();
      expect(await rowOf('i1')).toBeTruthy();
      await fireEvent(screen.getByRole('switch', { name: 'Show inactive teams', ...H }), 'valueChange', false);
      await waitFor(() => expect(screen.queryByTestId('team-row-i1', H)).toBeNull());
    });

    it('AC-7: the Add team and Manage teams buttons open their screens', async () => {
      await openMyTeams();
      await fireEvent.press(await screen.findByRole('button', { name: 'Add Team', ...H }));
      await waitFor(() => expect(screen).toHavePathname('/add-team'));
    });

    it('AC-7: the Manage teams button opens Manage Teams', async () => {
      await openMyTeams();
      await fireEvent.press(await screen.findByRole('button', { name: 'Manage Teams', ...H }));
      await waitFor(() => expect(screen).toHavePathname('/manage-teams'));
    });

    it('AC-7: pressing a row expands and collapses its player list, also with the accessibility label set', async () => {
      backend.seed(active());
      await openMyTeams();
      await rowOf('a1');
      expect(screen.queryByText(/^olivia\b/, H)).toBeNull();
      await fireEvent.press(screen.getByText('Slávia/3', H));
      expect(await screen.findByText(/^olivia\b/, H)).toBeTruthy();
      await fireEvent.press(screen.getByText('Slávia/3', H));
      await waitFor(() => expect(screen.queryByText(/^olivia\b/, H)).toBeNull());
    });

    it('AC-7: the Slovak row expands too', async () => {
      saveLanguage('sk');
      backend.seed(active());
      await openMyTeams();
      await rowOf('a1');
      await fireEvent.press(screen.getByText('Slávia/3', H));
      expect(await screen.findByText(/^olivia\b/, H)).toBeTruthy();
    });
  });

  describe('AC-8: compact row', () => {
    it('AC-8: a row has no strong frame and top and bottom padding below 14 points', async () => {
      backend.seed(active(), inactive());
      await openMyTeams();
      await showInactive();
      for (const id of ['a1', 'i1']) {
        const row = await rowOf(id);
        expect(hasNoStrongFrame(row, OLD_BLUE)).toBe(true);
        const { top, bottom } = verticalPadding(row);
        expect(top).toBeLessThan(14);
        expect(bottom).toBeLessThan(14);
      }
    });

    it('AC-8: every button in a row is at least 44 points high', async () => {
      backend.seed(active(), inactive());
      await openMyTeams();
      await showInactive();
      for (const id of ['a1', 'i1']) {
        const buttons = within(await rowOf(id)).getAllByRole('button', H);
        expect(buttons.length).toBeGreaterThan(0);
        for (const button of buttons) expect(guaranteedHeight(button)).toBeGreaterThanOrEqual(44);
      }
    });
  });
});
