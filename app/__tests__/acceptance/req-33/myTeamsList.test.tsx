import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { backend, ME, SOMEONE_ELSE, team } from '../../helpers/teamsMock';

const APP_DIR = './src/app';

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/teamsMock').backend.client,
}));
jest.mock('@react-native-community/datetimepicker', () => require('../../helpers/teamsMock').pickerModule());

beforeEach(() => {
  backend.reset();
});

async function openMyTeams() {
  await renderRouter(APP_DIR, { initialUrl: '/my-teams' });
}

/** The "place/court" texts of the listed teams, top to bottom (e.g. "Slávia/3"). */
function listedPlaces(): string[] {
  return screen
    .queryAllByText(/^\S+\/\S{1,2}$/, { hidden: true })
    .map((node) => String(node.props.children))
    .filter((text) => !/^[SW]\/\d{2}$/.test(text)); // season labels such as "S/26" are not place/court
}

describe('REQ-33: Create a team and show it in the My Teams list (list side)', () => {
  it('AC-1: with no teams "My Teams" shows an empty-state message and an "Add Team" button', async () => {
    await openMyTeams();
    const empty = await screen.findByTestId('teams-empty', { hidden: true });
    expect(String(empty.props.children).trim().length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Add Team', hidden: true })).toBeTruthy();
    expect(listedPlaces()).toEqual([]);
  });

  it('AC-1: the "Add Team" button is also there when teams exist, and the empty-state message is not', async () => {
    backend.seed(team({ id: 't1', place: 'Slávia', court: '3' }));
    await openMyTeams();
    await screen.findByText('Slávia/3', { hidden: true });
    expect(screen.getByRole('button', { name: 'Add Team', hidden: true })).toBeTruthy();
    expect(screen.queryByTestId('teams-empty', { hidden: true })).toBeNull();
  });

  it('AC-6: a listed team shows only season letter and 2-digit year, place/court, short day, "start - end" and player count', async () => {
    backend.seed(team({ id: 't1', place: 'Slávia', court: '3', season: 'summer', year: 2026, weekday: 1 }));
    await openMyTeams();
    expect(await screen.findByText('S/26', { hidden: true })).toBeTruthy();
    expect(screen.getByText('Slávia/3', { hidden: true })).toBeTruthy();
    expect(screen.getByText('Mon', { hidden: true })).toBeTruthy();
    // Postgres returns 18:00:00; the list shows 18:00.
    expect(screen.getByText('18:00 - 19:30', { hidden: true })).toBeTruthy();
    expect(screen.getByText(/\b1 player/i, { hidden: true })).toBeTruthy();
  });

  it('AC-6: winter teams use the letter W and the day is shortened (Wednesday -> Wed)', async () => {
    backend.seed(team({ id: 't1', place: 'Patrónka', court: '2', season: 'winter', year: 2025, weekday: 3 }));
    await openMyTeams();
    expect(await screen.findByText('W/25', { hidden: true })).toBeTruthy();
    expect(screen.getByText('Wed', { hidden: true })).toBeTruthy();
  });

  it('AC-7: only the active teams I belong to are listed (order since REQ-39: year, season, weekday, start time)', async () => {
    backend.seed(
      // oldest, mine (owner)
      team({ id: 't1', place: 'Slávia', court: '3', created_at: '2026-03-01T10:00:00.000Z' }),
      // newest of mine, someone else owns it and I am a member (2 players)
      team({
        id: 't2',
        place: 'Patrónka',
        court: '2',
        season: 'winter',
        year: 2025,
        weekday: 3,
        owner_id: SOMEONE_ELSE,
        member_ids: [SOMEONE_ELSE, ME],
        created_at: '2026-04-01T10:00:00.000Z',
      }),
      // mine but inactive
      team({ id: 't3', place: 'Draždiak', court: '1', active: false, created_at: '2026-05-01T10:00:00.000Z' }),
      // belongs to other members only
      team({
        id: 't4',
        place: 'Hidden',
        court: '9',
        owner_id: SOMEONE_ELSE,
        member_ids: [SOMEONE_ELSE],
        created_at: '2026-06-01T10:00:00.000Z',
      }),
    );
    await openMyTeams();
    await screen.findByText('Slávia/3', { hidden: true });
    // REQ-39 replaced "newest created first": t1 is summer 2026, t2 is winter 2025, so t1 comes first.
    expect(listedPlaces()).toEqual(['Slávia/3', 'Patrónka/2']);
    expect(screen.queryByText('Draždiak/1', { hidden: true })).toBeNull();
    expect(screen.queryByText('Hidden/9', { hidden: true })).toBeNull();
    expect(screen.getByText(/\b2 players/i, { hidden: true })).toBeTruthy();
  });

  it('NFR offline: when the list cannot be loaded an error state with "Try again" is shown, not an empty list', async () => {
    backend.seed(team({ id: 't1', place: 'Slávia', court: '3' }));
    backend.state.listFails = 'reject';
    await openMyTeams();
    const error = await screen.findByTestId('teams-error', { hidden: true });
    expect(String(error.props.children).trim().length).toBeGreaterThan(0);
    expect(String(error.props.children)).not.toMatch(/Network request failed/);
    expect(screen.queryByTestId('teams-empty', { hidden: true })).toBeNull();
    expect(listedPlaces()).toEqual([]);

    backend.state.listFails = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Try again', hidden: true }));
    expect(await screen.findByText('Slávia/3', { hidden: true })).toBeTruthy();
    expect(screen.queryByTestId('teams-error', { hidden: true })).toBeNull();
  });

  it('NFR offline: a server error from the list query also shows the error state without internal details', async () => {
    backend.state.listFails = 'error';
    await openMyTeams();
    const error = await screen.findByTestId('teams-error', { hidden: true });
    expect(String(error.props.children)).not.toMatch(/internal|secret/i);
    expect(screen.queryByTestId('teams-empty', { hidden: true })).toBeNull();
  });
});
