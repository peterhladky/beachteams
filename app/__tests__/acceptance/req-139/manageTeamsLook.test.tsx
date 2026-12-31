import { Alert, type AlertButton, StyleSheet } from 'react-native';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import type { TestInstance } from 'test-renderer';

import { fillOf, guaranteedHeight } from '../../helpers/buttonLook';
import { createLanguageMock } from '../../helpers/languageMock';
import { hasNoStrongFrame, verticalPadding } from '../../helpers/rowStyle';
import { switchIsNavy } from '../../helpers/switchLook';
import { backend, ME, SOMEONE_ELSE, team } from '../../helpers/teamsMock';

const APP_DIR = './src/app';
const H = { hidden: true } as const;
const OLD_BLUE = '#0033A0';
const NAVY = '#3a4f8f';

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/teamsMock').backend.client,
}));
jest.mock('@react-native-community/datetimepicker', () => require('../../helpers/teamsMock').pickerModule());

const mockLanguage = createLanguageMock();
jest.mock('../../../src/services/profile', () => ({
  getMyLanguage: (userId: string) => mockLanguage.getMyLanguage(userId),
}));

let alertSpy: jest.SpyInstance;

beforeEach(() => {
  backend.reset();
  backend.state.usernames = { [ME]: 'me_user', [SOMEONE_ELSE]: 'olivia' };
  mockLanguage.getMyLanguage.mockReset();
  mockLanguage.getMyLanguage.mockResolvedValue({ ok: true, language: 'en' });
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

// Different in every value a single-match query reads (place, season/year, weekday, times).
const activeTeam = () => team({ id: 'a1', place: 'Slávia', court: '3', season: 'summer', year: 2026, weekday: 1 });
const inactiveTeam = () =>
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
const saveLanguage = (language: string) => mockLanguage.getMyLanguage.mockResolvedValue({ ok: true, language });

async function openManage() {
  await renderRouter(APP_DIR, { initialUrl: '/manage-teams' });
}

/** A team list request that never answers, so the screen stays in its loading state. */
function neverLoad() {
  const never: Record<string, unknown> = {};
  for (const name of ['select', 'eq', 'order', 'limit', 'single', 'maybeSingle']) never[name] = () => never;
  never.then = () => undefined;
  backend.from.mockImplementationOnce(() => never as never);
}

/** The whole rendered screen as text, to prove the old blue is absent from every prop. */
const screenDump = () => JSON.stringify(screen.toJSON()).toLowerCase();

describe('REQ-139: Show Manage Teams in the new look', () => {
  describe('AC-1: centred title', () => {
    it('AC-1: the title "Manage Teams" has centred text', async () => {
      await openManage();
      const title = await screen.findByRole('header', { name: 'Manage Teams', ...H });
      expect(styleOf(title).textAlign).toBe('center');
    });

    it('AC-1: the Slovak title "Spravovať tímy" has centred text', async () => {
      saveLanguage('sk');
      await openManage();
      const title = await screen.findByRole('header', { name: 'Spravovať tímy', ...H });
      expect(styleOf(title).textAlign).toBe('center');
    });
  });

  describe('AC-9 and AC-10: two lines with long season and weekday names', () => {
    it('AC-9: a row has two lines: season and place/court, then weekday, times and "Inactive" for an inactive team', async () => {
      backend.seed(activeTeam(), inactiveTeam());
      await openManage();
      const a = within(await rowOf('a1'));
      const line1 = a.getByText('Summer 2026', H).parent;
      const line2 = a.getByText('Monday', H).parent;
      expect(line1).toBe(a.getByText('Slávia/3', H).parent);
      expect(line2).toBe(a.getByText('18:00 - 19:30', H).parent);
      expect(line1).not.toBe(line2);
      expect(a.queryByText('Inactive', H)).toBeNull();
      const i = within(await rowOf('i1'));
      expect(i.getByText('Winter 2025', H).parent).toBe(i.getByText('Draždiak/1', H).parent);
      const second = i.getByText('Wednesday', H).parent;
      expect(second).toBe(i.getByText('20:00 - 21:30', H).parent);
      expect(second).toBe(i.getByText('Inactive', H).parent);
      expect(i.getByText('Winter 2025', H).parent).not.toBe(second);
    });

    it('AC-9: the ball symbol separates the values, two in line 1 and line 2 of an active team', async () => {
      backend.seed(activeTeam());
      await openManage();
      const a = within(await rowOf('a1'));
      expect(a.getAllByText('🏐', H)).toHaveLength(2);
    });

    it('AC-10: the row shows the long season with the full year and the long weekday, not the short ones', async () => {
      backend.seed(activeTeam(), inactiveTeam());
      await openManage();
      const a = within(await rowOf('a1'));
      expect(a.getByText('Summer 2026', H)).toBeTruthy();
      expect(a.getByText('Monday', H)).toBeTruthy();
      expect(a.queryByText('S/26', H)).toBeNull();
      expect(a.queryByText('Mon', H)).toBeNull();
      const i = within(await rowOf('i1'));
      expect(i.getByText('Winter 2025', H)).toBeTruthy();
      expect(i.getByText('Wednesday', H)).toBeTruthy();
    });

    it('AC-10: the accessible names of the row button and the switch keep the short season', async () => {
      backend.seed(activeTeam());
      await openManage();
      expect(await screen.findByRole('button', { name: 'Edit team: S/26, Slávia', ...H })).toBeTruthy();
      expect(screen.getByRole('switch', { name: 'Active: S/26, Slávia', ...H })).toBeTruthy();
    });

    it('AC-9 and AC-10: in Slovak the row shows "Leto 2026", "pondelok" and "Neaktívny" on two lines', async () => {
      saveLanguage('sk');
      backend.seed(activeTeam(), inactiveTeam());
      await openManage();
      const a = within(await rowOf('a1'));
      expect(a.getByText('Leto 2026', H).parent).toBe(a.getByText('Slávia/3', H).parent);
      expect(a.getByText('pondelok', H).parent).toBe(a.getByText('18:00 - 19:30', H).parent);
      expect(a.getByText('Leto 2026', H).parent).not.toBe(a.getByText('pondelok', H).parent);
      const i = within(await rowOf('i1'));
      expect(i.getByText('Zima 2025', H)).toBeTruthy();
      expect(i.getByText('streda', H).parent).toBe(i.getByText('Neaktívny', H).parent);
      expect(a.queryByText('L/26', H)).toBeNull();
      expect(a.queryByText('Po', H)).toBeNull();
    });
  });

  describe('AC-2: centred row texts', () => {
    it('AC-2: every text in an active and an inactive row is centred', async () => {
      backend.seed(activeTeam(), inactiveTeam());
      await openManage();
      for (const id of ['a1', 'i1']) {
        const texts = within(await rowOf(id)).getAllByText(/./, H);
        expect(texts.length).toBeGreaterThanOrEqual(4);
        for (const node of texts) expect(styleOf(node).textAlign).toBe('center');
      }
      const row = within(await rowOf('a1'));
      for (const text of ['Summer 2026', 'Slávia/3', 'Monday', '18:00 - 19:30']) {
        expect(styleOf(row.getByText(text, H)).textAlign).toBe('center');
      }
      expect(styleOf(within(await rowOf('i1')).getByText('Inactive', H)).textAlign).toBe('center');
    });

    it('AC-2: in Slovak every text in the rows is centred too, also "Neaktívny"', async () => {
      saveLanguage('sk');
      backend.seed(activeTeam(), inactiveTeam());
      await openManage();
      for (const id of ['a1', 'i1']) {
        const texts = within(await rowOf(id)).getAllByText(/./, H);
        expect(texts.length).toBeGreaterThanOrEqual(4);
        for (const node of texts) expect(styleOf(node).textAlign).toBe('center');
      }
      expect(within(await rowOf('i1')).getByText('Neaktívny', H)).toBeTruthy();
    });
  });

  describe('AC-3: narrow frameless row', () => {
    it('AC-3: a row has no strong frame and top and bottom padding below 14 points', async () => {
      backend.seed(activeTeam(), inactiveTeam());
      await openManage();
      for (const id of ['a1', 'i1']) {
        const row = await rowOf(id);
        expect(hasNoStrongFrame(row, OLD_BLUE)).toBe(true);
        const { top, bottom } = verticalPadding(row);
        expect(top).toBeLessThan(14);
        expect(bottom).toBeLessThan(14);
      }
    });

    it('AC-3: every button in a row is at least 44 points high', async () => {
      backend.seed(activeTeam(), inactiveTeam());
      await openManage();
      for (const id of ['a1', 'i1']) {
        const buttons = within(await rowOf(id)).getAllByRole('button', H);
        expect(buttons.length).toBeGreaterThanOrEqual(1);
        for (const button of buttons) expect(guaranteedHeight(button)).toBeGreaterThanOrEqual(44);
      }
    });
  });

  describe('AC-4: "Inactive" text stays', () => {
    it('AC-4: an inactive team shows "Inactive" in its row and an active team does not', async () => {
      backend.seed(activeTeam(), inactiveTeam());
      await openManage();
      expect(within(await rowOf('i1')).getByText('Inactive', H)).toBeTruthy();
      expect(within(await rowOf('a1')).queryByText(/inactive/i, H)).toBeNull();
      expect(screen.getAllByText('Inactive', H)).toHaveLength(1);
    });

    it('AC-4: in Slovak the inactive row shows "Neaktívny" and the active row does not', async () => {
      saveLanguage('sk');
      backend.seed(activeTeam(), inactiveTeam());
      await openManage();
      expect(within(await rowOf('i1')).getByText('Neaktívny', H)).toBeTruthy();
      expect(within(await rowOf('a1')).queryByText(/neakt/i, H)).toBeNull();
    });
  });

  describe('AC-5: navy switch', () => {
    it('AC-5: the switch is navy (#3A4F8F) when on and keeps its name "Active: <season>, <place>"', async () => {
      backend.seed(activeTeam(), inactiveTeam());
      await openManage();
      const sw = within(await rowOf('a1')).getByRole('switch', { name: 'Active: S/26, Slávia', ...H });
      expect(sw.props.value).toBe(true);
      expect(switchIsNavy(sw)).toBe(true);
      // The inactive team's switch is off now, but its "on" colour is navy too.
      const other = within(await rowOf('i1')).getByRole('switch', { name: 'Active: W/25, Draždiak', ...H });
      expect(switchIsNavy(other)).toBe(true);
    });

    it('AC-5: in Slovak the switch is navy and named "Aktívny: <season>, <place>"', async () => {
      saveLanguage('sk');
      backend.seed(activeTeam());
      await openManage();
      const sw = within(await rowOf('a1')).getByRole('switch', { name: 'Aktívny: L/26, Slávia', ...H });
      expect(switchIsNavy(sw)).toBe(true);
    });

    it('AC-5: switching off asks first and deactivates only after "Deactivate"', async () => {
      backend.seed(activeTeam());
      await openManage();
      const sw = await screen.findByRole('switch', { name: 'Active: S/26, Slávia', ...H });
      await fireEvent(sw, 'valueChange', false);
      expect(alertSpy).toHaveBeenCalledTimes(1);
      expect(alertSpy.mock.calls[0][0]).toBe('Deactivate this team?');
      expect(backend.state.teams[0].active).toBe(true);
      const buttons = (alertSpy.mock.calls[0][2] ?? []) as AlertButton[];
      await act(async () => {
        buttons.find((b) => b.text === 'Deactivate')?.onPress?.();
      });
      expect(await within(await rowOf('a1')).findByText('Inactive', H)).toBeTruthy();
      expect(backend.state.teams[0].active).toBe(false);
      expect(backend.rpc).toHaveBeenCalledWith('set_team_active', { p_team: 'a1', p_active: false });
    });

    it('AC-5: switching an inactive team on reactivates it without a question', async () => {
      backend.seed(inactiveTeam());
      await openManage();
      const sw = await screen.findByRole('switch', { name: 'Active: W/25, Draždiak', ...H });
      await fireEvent(sw, 'valueChange', true);
      await waitFor(() => expect(backend.state.teams[0].active).toBe(true));
      expect(alertSpy).not.toHaveBeenCalled();
      await waitFor(() => expect(within(screen.getByTestId('team-row-i1', H)).queryByText('Inactive', H)).toBeNull());
      expect(backend.rpc).toHaveBeenCalledWith('set_team_active', { p_team: 'i1', p_active: true });
    });
  });

  describe('AC-6: error state', () => {
    it('AC-6: the friendly error text is shown with a "Try again" button on a navy background that loads again', async () => {
      backend.seed(activeTeam());
      backend.state.listFails = 'reject';
      await openManage();
      expect(await screen.findByTestId('manage-error', H)).toBeTruthy();
      expect(screen.getByText('We could not load your teams. Check your connection and try again.', H)).toBeTruthy();
      const button = screen.getByRole('button', { name: 'Try again', ...H });
      expect(fillOf(button)).toBe(NAVY);
      expect(screenDump()).not.toContain(OLD_BLUE.toLowerCase());

      backend.state.listFails = false;
      await fireEvent.press(button);
      expect(await rowOf('a1')).toBeTruthy();
      expect(screen.queryByTestId('manage-error', H)).toBeNull();
      expect(screen.queryByRole('button', { name: 'Try again', ...H })).toBeNull();
    });

    it('AC-6: in Slovak "Skúsiť znova" is navy and loads again', async () => {
      saveLanguage('sk');
      backend.seed(activeTeam());
      backend.state.listFails = 'error';
      await openManage();
      expect(await screen.findByTestId('manage-error', H)).toBeTruthy();
      const button = screen.getByRole('button', { name: 'Skúsiť znova', ...H });
      expect(fillOf(button)).toBe(NAVY);
      backend.state.listFails = false;
      await fireEvent.press(button);
      expect(await rowOf('a1')).toBeTruthy();
    });
  });

  describe('AC-7: loading state', () => {
    it('AC-7: the spinner is navy (#3A4F8F) and the old blue #0033A0 appears nowhere on the screen', async () => {
      neverLoad();
      await openManage();
      const spinner = await screen.findByLabelText('Loading your teams', H);
      expect(String(spinner.props.color).toLowerCase()).toBe(NAVY);
      expect(screenDump()).not.toContain(OLD_BLUE.toLowerCase());
    });

    it('AC-7: in Slovak the spinner is navy too', async () => {
      saveLanguage('sk');
      neverLoad();
      await openManage();
      const spinner = await screen.findByLabelText('Načítavajú sa tvoje tímy', H);
      expect(String(spinner.props.color).toLowerCase()).toBe(NAVY);
    });
  });

  describe('AC-8: behaviour unchanged', () => {
    it('AC-8: pressing the texts of a row opens Edit team for that team', async () => {
      backend.seed(activeTeam(), inactiveTeam());
      await openManage();
      await rowOf('a1');
      await fireEvent.press(within(await rowOf('i1')).getByText('Draždiak/1', H));
      await waitFor(() => expect(screen).toHavePathname('/edit-team'));
      expect(screen).toHaveSearchParams({ id: 'i1' });
    });

    it('AC-8: with no owned team the existing empty message is shown and no row or switch', async () => {
      await openManage();
      expect(await screen.findByText('You do not own any team yet.', H)).toBeTruthy();
      expect(screen.getByTestId('manage-empty', H)).toBeTruthy();
      expect(screen.queryByRole('switch', { name: /^Active/, ...H })).toBeNull();
    });

    it('AC-8: the Slovak empty message is shown', async () => {
      saveLanguage('sk');
      await openManage();
      expect(await screen.findByText('Zatiaľ nevlastníš žiadny tím.', H)).toBeTruthy();
    });
  });
});
