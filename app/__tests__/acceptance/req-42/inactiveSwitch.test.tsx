import { StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import type { TestInstance } from 'test-renderer';

import { backend, ME, team } from '../../helpers/teamsMock';

const APP_DIR = './src/app';

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/teamsMock').backend.client,
}));
jest.mock('@react-native-community/datetimepicker', () => require('../../helpers/teamsMock').pickerModule());

beforeEach(() => {
  backend.reset();
  backend.state.usernames = { [ME]: 'me_user', 'user-3': 'Zoe' };
});

// Every value a single-match query reads differs between the teams.
const activeA = () =>
  team({ id: 'a1', place: 'Slávia', court: '3', season: 'summer', year: 2026, weekday: 1, start_time: '18:00:00', end_time: '19:30:00' });
const inactiveB = () =>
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
    member_ids: [ME, 'user-3'],
  });
// Newest year: the inactive team must be sorted in among the active ones by the usual rules.
const inactiveNewest = () =>
  team({
    id: 'i2',
    place: 'Patrónka',
    court: '2',
    season: 'summer',
    year: 2027,
    weekday: 5,
    start_time: '07:00:00',
    end_time: '08:00:00',
    active: false,
  });

const LABEL = 'Show inactive teams';

async function openMyTeams() {
  await renderRouter(APP_DIR, { initialUrl: '/my-teams' });
}

async function theSwitch() {
  return screen.findByRole('switch', { name: LABEL, hidden: true });
}

async function turn(on: boolean) {
  const sw = await theSwitch();
  await fireEvent(sw, 'valueChange', on);
}

function listedPlaces(): string[] {
  return screen
    .queryAllByText(/^\S+\/\S{1,2}$/, { hidden: true })
    .map((node) => String(node.props.children))
    .filter((text) => !/^[SW]\/\d{2}$/.test(text));
}

function styleOf(node: TestInstance) {
  return StyleSheet.flatten(node.props.style) ?? {};
}

function isRed(node: TestInstance): boolean {
  const color = styleOf(node).color;
  if (typeof color !== 'string') return false;
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (!m) return /^red$/i.test(color);
  const [r, g, b] = [m[1], m[2], m[3]].map((h) => parseInt(h, 16));
  return r >= 150 && g <= 60 && b <= 80;
}

const isItalic = (node: TestInstance) => styleOf(node).fontStyle === 'italic';

describe('REQ-42: Show or hide inactive teams with a switch on My Teams', () => {
  it('AC-1: with no teams a switch "Show inactive teams" is visible and off', async () => {
    await openMyTeams();
    await screen.findByTestId('teams-empty', { hidden: true });
    const sw = await theSwitch();
    expect(sw.props.value).toBe(false);
  });

  it('AC-1: with teams the switch is visible and off', async () => {
    backend.seed(activeA(), inactiveB());
    await openMyTeams();
    await screen.findByText('Slávia/3', { hidden: true });
    const sw = await theSwitch();
    expect(sw.props.value).toBe(false);
    expect(screen.getByText(LABEL, { hidden: true })).toBeTruthy();
  });

  it('AC-1: the switch is shown at the top, above the list of teams', async () => {
    backend.seed(activeA());
    await openMyTeams();
    await screen.findByText('Slávia/3', { hidden: true });
    await theSwitch();
    const all = screen
      .getAllByText(/^(Show inactive teams|Slávia\/3)$/, { hidden: true })
      .map((n) => String(n.props.children));
    expect(all).toEqual([LABEL, 'Slávia/3']);
  });

  it('AC-2: with the switch off only my active teams are listed (as before)', async () => {
    backend.seed(activeA(), inactiveB());
    await openMyTeams();
    await screen.findByText('Slávia/3', { hidden: true });
    expect((await theSwitch()).props.value).toBe(false);
    expect(listedPlaces()).toEqual(['Slávia/3']);
    expect(screen.queryByText('Draždiak/1', { hidden: true })).toBeNull();
    expect(screen.queryByText('Inactive', { hidden: true })).toBeNull();
  });

  it('AC-3: turning the switch on lists inactive teams together with active ones in the usual order, with the same details', async () => {
    backend.seed(activeA(), inactiveB(), inactiveNewest());
    await openMyTeams();
    await screen.findByText('Slávia/3', { hidden: true });
    expect(listedPlaces()).toEqual(['Slávia/3']);
    await turn(true);
    expect(await screen.findByText('Draždiak/1', { hidden: true })).toBeTruthy();
    // year 2027 first, then 2026, then 2025
    expect(listedPlaces()).toEqual(['Patrónka/2', 'Slávia/3', 'Draždiak/1']);
    // details of the inactive teams
    expect(screen.getByText('W/25', { hidden: true })).toBeTruthy();
    expect(screen.getByText('Wed', { hidden: true })).toBeTruthy();
    expect(screen.getByText('20:00 - 21:30', { hidden: true })).toBeTruthy();
    expect(screen.getByText('2 players', { hidden: true })).toBeTruthy();
    expect(screen.getByText('S/27', { hidden: true })).toBeTruthy();
    expect(screen.getByText('Fri', { hidden: true })).toBeTruthy();
    expect(screen.getByText('07:00 - 08:00', { hidden: true })).toBeTruthy();
    // and the active one is still complete
    expect(screen.getByText('S/26', { hidden: true })).toBeTruthy();
    expect(screen.getByText('18:00 - 19:30', { hidden: true })).toBeTruthy();
    expect((await theSwitch()).props.value).toBe(true);
  });

  it('AC-3: only teams I belong to are listed, also with the switch on', async () => {
    backend.seed(
      activeA(),
      inactiveB(),
      team({ id: 'x1', place: 'Cudzia', court: '9', owner_id: 'user-2', member_ids: ['user-2'], active: false }),
    );
    await openMyTeams();
    await screen.findByText('Slávia/3', { hidden: true });
    await turn(true);
    await screen.findByText('Draždiak/1', { hidden: true });
    expect(screen.queryByText('Cudzia/9', { hidden: true })).toBeNull();
  });

  it('AC-4: with the switch on an inactive team is red, italic and marked "Inactive"; an active team is none of these', async () => {
    backend.seed(activeA(), inactiveB());
    await openMyTeams();
    await screen.findByText('Slávia/3', { hidden: true });
    await turn(true);
    await screen.findByText('Draždiak/1', { hidden: true });
    // REQ-120 replaced this: inactive = another colour (no longer red) + italic, and no "Inactive" marker text.
    const activeColor = styleOf(screen.getByText('Slávia/3', { hidden: true })).color;
    for (const text of ['Draždiak/1', 'W/25', 'Wed', '20:00 - 21:30']) {
      const node = screen.getByText(text, { hidden: true });
      expect(styleOf(node).color).not.toBe(activeColor);
      expect(isItalic(node)).toBe(true);
    }
    expect(screen.queryByText('Inactive', { hidden: true })).toBeNull();
    for (const text of ['Slávia/3', 'S/26', 'Mon', '18:00 - 19:30']) {
      const node = screen.getByText(text, { hidden: true });
      expect(isRed(node)).toBe(false);
      expect(isItalic(node)).toBe(false);
    }
  });

  it('AC-5: turning the switch off again removes the inactive teams and keeps the active ones', async () => {
    backend.seed(activeA(), inactiveB());
    await openMyTeams();
    await screen.findByText('Slávia/3', { hidden: true });
    await turn(true);
    await screen.findByText('Draždiak/1', { hidden: true });
    await turn(false);
    await waitFor(() => expect(screen.queryByText('Draždiak/1', { hidden: true })).toBeNull());
    expect(screen.getByText('Slávia/3', { hidden: true })).toBeTruthy();
    expect(screen.queryByText('Inactive', { hidden: true })).toBeNull();
    expect((await theSwitch()).props.value).toBe(false);
  });

  it('AC-6: tapping an inactive team shows its players like an active team, tapping again collapses it', async () => {
    backend.seed(activeA(), inactiveB());
    await openMyTeams();
    await screen.findByText('Slávia/3', { hidden: true });
    await turn(true);
    await screen.findByText('Draždiak/1', { hidden: true });
    expect(screen.queryByText(/^Zoe\b/, { hidden: true })).toBeNull();
    await fireEvent.press(screen.getByText('Draždiak/1', { hidden: true }));
    expect(await screen.findByText(/^Zoe\b/, { hidden: true })).toBeTruthy();
    expect(screen.getByText(/^me_user\b/, { hidden: true })).toBeTruthy();
    await fireEvent.press(screen.getByText('Draždiak/1', { hidden: true }));
    await waitFor(() => expect(screen.queryByText(/^Zoe\b/, { hidden: true })).toBeNull());
  });

  it('AC-7: after leaving My Teams and coming back the switch is off and only active teams are listed', async () => {
    backend.seed(activeA(), inactiveB());
    await openMyTeams();
    await screen.findByText('Slávia/3', { hidden: true });
    await turn(true);
    await screen.findByText('Draždiak/1', { hidden: true });
    await fireEvent.press(screen.getByRole('button', { name: 'Manage Teams', hidden: true }));
    await waitFor(() => expect(screen).toHavePathname('/manage-teams'));
    await act(async () => {
      router.back();
    });
    await waitFor(() => expect(screen).toHavePathname('/my-teams'));
    await screen.findByText('Slávia/3', { hidden: true });
    expect((await theSwitch()).props.value).toBe(false);
    await waitFor(() => expect(screen.queryByText('Draždiak/1', { hidden: true })).toBeNull());
    expect(screen.queryByText('Inactive', { hidden: true })).toBeNull();
  });

  it('AC-8: with only inactive teams the empty message shows while the switch is off and goes away when it is on', async () => {
    backend.seed(inactiveB());
    await openMyTeams();
    expect(await screen.findByTestId('teams-empty', { hidden: true })).toBeTruthy();
    expect(screen.queryByText('Draždiak/1', { hidden: true })).toBeNull();
    await turn(true);
    expect(await screen.findByText('Draždiak/1', { hidden: true })).toBeTruthy();
    expect(screen.queryByTestId('teams-empty', { hidden: true })).toBeNull();
    // REQ-120 replaced this: no "Inactive" marker text on My Teams rows; the inactive row itself is listed.
    expect(await screen.findByTestId('team-row-i1', { hidden: true })).toBeTruthy();
  });

  it.each(['reject', 'error'] as const)(
    'AC-9: when the list cannot be loaded after turning the switch on (%s) a friendly error with "Try again" replaces the list and the switch stays visible and on',
    async (failure) => {
      backend.seed(activeA(), inactiveB());
      await openMyTeams();
      await screen.findByText('Slávia/3', { hidden: true });
      backend.state.listFails = failure;
      await turn(true);
      expect(await screen.findByTestId('teams-error', { hidden: true })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Try again', hidden: true })).toBeTruthy();
      expect(screen.queryByText('Slávia/3', { hidden: true })).toBeNull();
      expect(screen.queryByText(/secret-detail|TypeError|Network request failed/i, { hidden: true })).toBeNull();
      expect((await theSwitch()).props.value).toBe(true);
    },
  );

  it('AC-9: "Try again" reloads with the inactive teams included', async () => {
    backend.seed(activeA(), inactiveB());
    await openMyTeams();
    await screen.findByText('Slávia/3', { hidden: true });
    backend.state.listFails = 'reject';
    await turn(true);
    await screen.findByTestId('teams-error', { hidden: true });
    backend.state.listFails = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Try again', hidden: true }));
    expect(await screen.findByText('Draždiak/1', { hidden: true })).toBeTruthy();
    expect(screen.getByText('Slávia/3', { hidden: true })).toBeTruthy();
    expect((await theSwitch()).props.value).toBe(true);
  });

  it('AC-9: the switch is also visible and off when the first load fails', async () => {
    backend.state.listFails = 'error';
    await openMyTeams();
    await screen.findByTestId('teams-error', { hidden: true });
    expect((await theSwitch()).props.value).toBe(false);
  });
});
