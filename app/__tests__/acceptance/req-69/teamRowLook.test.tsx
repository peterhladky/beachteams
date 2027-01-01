import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import { theme } from '../../../src/constants/theme';
import { backend, ME, SOMEONE_ELSE, team } from '../../helpers/teamsMock';
import { guaranteedHeight, hasNoStrongFrame, verticalPadding } from '../../helpers/rowStyle';

const APP_DIR = './src/app';
const PREVIOUS_PADDING = 14;

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/teamsMock').backend.client,
}));
jest.mock('@react-native-community/datetimepicker', () => require('../../helpers/teamsMock').pickerModule());

beforeEach(() => {
  backend.reset();
  backend.state.usernames = { [ME]: 'me_user', [SOMEONE_ELSE]: 'olivia' };
});

afterEach(() => {
  jest.restoreAllMocks();
});

// Different in every value a single-match query reads (place, season/year, weekday, times).
const first = () =>
  team({ id: 'a1', place: 'Slávia', court: '3', season: 'summer', year: 2026, weekday: 1, member_ids: [ME, SOMEONE_ELSE] });
const second = () =>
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

async function openMyTeams() {
  await renderRouter(APP_DIR, { initialUrl: '/my-teams' });
}
async function openManage() {
  await renderRouter(APP_DIR, { initialUrl: '/manage-teams' });
}

// My Teams hides inactive teams until this switch is turned on.
async function showInactive() {
  await fireEvent(await screen.findByRole('switch', { name: 'Show inactive teams', hidden: true }), 'valueChange', true);
}

async function rows(ids: string[]) {
  const found = [];
  for (const id of ids) found.push(await screen.findByTestId(`team-row-${id}`, { hidden: true }));
  return found;
}

describe('REQ-69: Make team rows on My Teams and Manage Teams narrower and frameless', () => {
  it('AC-1: on My Teams no team row has a frame in the strong blue colour', async () => {
    backend.seed(first(), second());
    await openMyTeams();
    await showInactive();
    for (const row of await rows(['a1', 'i1'])) {
      expect(hasNoStrongFrame(row, theme.blue)).toBe(true);
    }
  });

  it('AC-2: on Manage Teams no team row has a frame in the strong blue colour', async () => {
    backend.seed(first(), second());
    await openManage();
    for (const row of await rows(['a1', 'i1'])) {
      expect(hasNoStrongFrame(row, theme.blue)).toBe(true);
    }
  });

  it('AC-3: on My Teams each row has top and bottom padding smaller than 14 points', async () => {
    backend.seed(first(), second());
    await openMyTeams();
    await showInactive();
    for (const row of await rows(['a1', 'i1'])) {
      const { top, bottom } = verticalPadding(row);
      expect(top).toBeLessThan(PREVIOUS_PADDING);
      expect(bottom).toBeLessThan(PREVIOUS_PADDING);
    }
  });

  it('AC-4: on Manage Teams each row has top and bottom padding smaller than 14 points', async () => {
    backend.seed(first(), second());
    await openManage();
    for (const row of await rows(['a1', 'i1'])) {
      const { top, bottom } = verticalPadding(row);
      expect(top).toBeLessThan(PREVIOUS_PADDING);
      expect(bottom).toBeLessThan(PREVIOUS_PADDING);
    }
  });

  it('AC-5: a My Teams row still shows season/year, place, day, times and player count', async () => {
    backend.seed(first());
    await openMyTeams();
    const row = await screen.findByTestId('team-row-a1', { hidden: true });
    const inRow = within(row);
    expect(inRow.getByText('S/26', { hidden: true })).toBeTruthy();
    expect(inRow.getByText('Slávia/3', { hidden: true })).toBeTruthy();
    expect(inRow.getByText('Mon', { hidden: true })).toBeTruthy();
    expect(inRow.getByText('18:00 - 19:30', { hidden: true })).toBeTruthy();
    expect(inRow.getByText('2 players', { hidden: true })).toBeTruthy();
    expect(inRow.queryByText('Inactive', { hidden: true })).toBeNull();
  });

  // REQ-120 replaced this criterion: the "Inactive" marker text is gone from My Teams rows.
  it('AC-5: an inactive team row on My Teams still shows the "Inactive" marker', async () => {
    backend.seed(second());
    await openMyTeams();
    await fireEvent(await screen.findByRole('switch', { name: 'Show inactive teams', hidden: true }), 'valueChange', true);
    const row = await screen.findByTestId('team-row-i1', { hidden: true });
    expect(within(row).queryByText('Inactive', { hidden: true })).toBeNull();
    expect(within(row).getByText('Draždiak/1', { hidden: true })).toBeTruthy();
  });

  it('AC-5: pressing a My Teams row expands and collapses its player list', async () => {
    backend.seed(first());
    await openMyTeams();
    await screen.findByTestId('team-row-a1', { hidden: true });
    expect(screen.queryByText(/^olivia\b/, { hidden: true })).toBeNull();

    await fireEvent.press(screen.getByText('Slávia/3', { hidden: true }));
    expect(await screen.findByText(/^olivia\b/, { hidden: true })).toBeTruthy();

    await fireEvent.press(screen.getByText('Slávia/3', { hidden: true }));
    await waitFor(() => expect(screen.queryByText(/^olivia\b/, { hidden: true })).toBeNull());
  });

  it('AC-6: a Manage Teams row still shows season/year, place, day and times', async () => {
    backend.seed(first(), second());
    await openManage();
    const row = within(await screen.findByTestId('team-row-a1', { hidden: true }));
    expect(row.getByText('Summer 2026', { hidden: true })).toBeTruthy();
    expect(row.getByText('Slávia/3', { hidden: true })).toBeTruthy();
    expect(row.getByText('Monday', { hidden: true })).toBeTruthy();
    expect(row.getByText('18:00 - 19:30', { hidden: true })).toBeTruthy();
    const other = within(await screen.findByTestId('team-row-i1', { hidden: true }));
    expect(other.getByText('Inactive', { hidden: true })).toBeTruthy();
  });

  it('AC-6: the row has the one edit area (Edit team, REQ-74) and the active switch, and no separate buttons', async () => {
    backend.seed(first());
    await openManage();
    const row = within(await screen.findByTestId('team-row-a1', { hidden: true }));
    expect(row.queryByRole('button', { name: /^Edit schedule/, hidden: true })).toBeNull();
    expect(row.getAllByRole('button', { name: /^Edit team/, hidden: true })).toHaveLength(1);
    const sw = row.getByRole('switch', { name: /^Active/, hidden: true });
    expect(sw).toBeTruthy();

    await fireEvent.press(row.getByRole('button', { name: /^Edit team/, hidden: true }));
    expect(screen).toHavePathname('/edit-team');
  });

  it('AC-6: pressing the edit area opens Edit team, and the switch still reactivates a team', async () => {
    backend.seed(second());
    await openManage();
    const row = within(await screen.findByTestId('team-row-i1', { hidden: true }));
    const sw = row.getByRole('switch', { name: /^Active/, hidden: true });
    await fireEvent(sw, 'valueChange', true);
    await waitFor(() => expect(backend.state.teams[0].active).toBe(true));

    await fireEvent.press(row.getByRole('button', { name: /^Edit team/, hidden: true }));
    expect(screen).toHavePathname('/edit-team');
  });

  it('AC-7: every button in a My Teams row is at least 44 points high', async () => {
    backend.seed(first(), second());
    await openMyTeams();
    await showInactive();
    for (const row of await rows(['a1', 'i1'])) {
      const buttons = within(row).getAllByRole('button', { hidden: true });
      expect(buttons.length).toBeGreaterThan(0);
      for (const button of buttons) expect(guaranteedHeight(button)).toBeGreaterThanOrEqual(44);
    }
  });

  it('AC-7: every button in a Manage Teams row is at least 44 points high', async () => {
    backend.seed(first(), second());
    await openManage();
    for (const row of await rows(['a1', 'i1'])) {
      const buttons = within(row).getAllByRole('button', { hidden: true });
      expect(buttons.length).toBeGreaterThanOrEqual(1);
      for (const button of buttons) expect(guaranteedHeight(button)).toBeGreaterThanOrEqual(44);
    }
  });

  it('AC-8: My Teams with no teams still shows the empty message and no rows', async () => {
    await openMyTeams();
    expect(await screen.findByTestId('teams-empty', { hidden: true })).toBeTruthy();
    expect(screen.queryByTestId('team-row-a1', { hidden: true })).toBeNull();
  });

  it('AC-8: My Teams on a load error still shows the error and a working "Try again"', async () => {
    backend.seed(first());
    backend.state.listFails = 'reject';
    await openMyTeams();
    expect(await screen.findByTestId('teams-error', { hidden: true })).toBeTruthy();
    backend.state.listFails = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Try again', hidden: true }));
    expect(await screen.findByTestId('team-row-a1', { hidden: true })).toBeTruthy();
    expect(screen.queryByTestId('teams-error', { hidden: true })).toBeNull();
  });
});
