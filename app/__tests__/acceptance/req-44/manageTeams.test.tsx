import { Alert, type AlertButton } from 'react-native';
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { backend, ME, SOMEONE_ELSE, team } from '../../helpers/teamsMock';

const APP_DIR = './src/app';

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/teamsMock').backend.client,
}));
jest.mock('@react-native-community/datetimepicker', () => require('../../helpers/teamsMock').pickerModule());

let alertSpy: jest.SpyInstance;

beforeEach(() => {
  backend.reset();
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

const activeTeam = () => team({ id: 'a1', place: 'Slávia', court: '3', season: 'summer', year: 2026, weekday: 1 });
// Times differ from activeTeam() (helper default 18:00 - 19:30), so each time range matches one row only.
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
const playedOnly = () =>
  team({
    id: 'p1',
    place: 'Patrónka',
    court: '2',
    owner_id: SOMEONE_ELSE,
    member_ids: [SOMEONE_ELSE, ME],
  });

const activeCalls = () => backend.rpc.mock.calls.filter(([name]) => name === 'set_team_active');

async function openMyTeams() {
  await renderRouter(APP_DIR, { initialUrl: '/my-teams' });
}

async function openManage() {
  await renderRouter(APP_DIR, { initialUrl: '/manage-teams' });
}

async function toggle(label: RegExp) {
  const sw = await screen.findByRole('switch', { name: label, hidden: true });
  await fireEvent(sw, 'valueChange', !sw.props.value);
  return sw;
}

async function askToDeactivate() {
  await toggle(/Slávia/);
  expect(alertSpy).toHaveBeenCalledTimes(1);
  const [title, , buttons] = alertSpy.mock.calls[0];
  return { title, buttons: (buttons ?? []) as AlertButton[] };
}

async function confirmDeactivate() {
  const { buttons } = await askToDeactivate();
  const button = buttons.find((b) => b.text === 'Deactivate');
  await act(async () => {
    button?.onPress?.();
  });
}

describe('REQ-44: Manage Teams: list owned teams, deactivate and reactivate', () => {
  it('AC-1: My Teams shows a "Manage Teams" button next to "Add Team" when there are no teams', async () => {
    await openMyTeams();
    expect(await screen.findByRole('button', { name: 'Manage Teams', hidden: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add Team', hidden: true })).toBeTruthy();
  });

  it('AC-1: the button is also shown with teams, and pressing it opens the Manage Teams screen', async () => {
    backend.seed(activeTeam());
    await openMyTeams();
    await screen.findByText('Slávia/3', { hidden: true });
    const button = screen.getByRole('button', { name: 'Manage Teams', hidden: true });
    expect(screen.getByRole('button', { name: 'Add Team', hidden: true })).toBeTruthy();
    await fireEvent.press(button);
    expect(await screen.findByRole('switch', { name: /Slávia/, hidden: true })).toBeTruthy();
    expect(screen).toHavePathname('/manage-teams');
  });

  it('AC-2: lists exactly my two owned teams with their details, the inactive one marked "Inactive"', async () => {
    backend.seed(activeTeam(), inactiveTeam(), playedOnly());
    await openManage();
    expect(await screen.findByText('Slávia/3', { hidden: true })).toBeTruthy();
    expect(screen.getByText('Summer 2026', { hidden: true })).toBeTruthy();
    expect(screen.getByText('Monday', { hidden: true })).toBeTruthy();
    expect(screen.getByText('18:00 - 19:30', { hidden: true })).toBeTruthy();
    expect(screen.getByText('Draždiak/1', { hidden: true })).toBeTruthy();
    expect(screen.getByText('Winter 2025', { hidden: true })).toBeTruthy();
    expect(screen.getByText('Wednesday', { hidden: true })).toBeTruthy();
    expect(screen.getByText('20:00 - 21:30', { hidden: true })).toBeTruthy();
    expect(screen.getAllByText('Inactive', { hidden: true })).toHaveLength(1);
    expect(screen.queryByText('Patrónka/2', { hidden: true })).toBeNull();
    expect(screen.getAllByRole('switch', { hidden: true })).toHaveLength(2);
  });

  it('AC-3: with no owned team a short friendly empty message is shown', async () => {
    backend.seed(playedOnly());
    await openManage();
    const empty = await screen.findByTestId('manage-empty', { hidden: true });
    expect(String(empty.props.children).trim().length).toBeGreaterThan(0);
    expect(screen.queryByRole('switch', { hidden: true })).toBeNull();
  });

  it.each(['reject', 'error'] as const)(
    'AC-4: when loading fails (%s) a friendly error and "Try again" are shown, and pressing it loads again',
    async (failure) => {
      backend.seed(activeTeam());
      backend.state.listFails = failure;
      await openManage();
      const error = await screen.findByTestId('manage-error', { hidden: true });
      expect(String(error.props.children)).not.toMatch(/secret|TypeError|Network request failed|XX000/i);
      expect(screen.queryByText('Slávia/3', { hidden: true })).toBeNull();
      backend.state.listFails = false;
      await fireEvent.press(screen.getByRole('button', { name: 'Try again', hidden: true }));
      expect(await screen.findByText('Slávia/3', { hidden: true })).toBeTruthy();
      expect(screen.queryByTestId('manage-error', { hidden: true })).toBeNull();
    },
  );

  it('AC-5: switching an active team off asks "Deactivate this team?" with Cancel and Deactivate, saving nothing yet', async () => {
    backend.seed(activeTeam());
    await openManage();
    const { title, buttons } = await askToDeactivate();
    expect(title).toBe('Deactivate this team?');
    expect(buttons.map((b) => b.text)).toEqual(['Cancel', 'Deactivate']);
    expect(buttons[0].style).toBe('cancel');
    expect(activeCalls()).toHaveLength(0);
    expect(backend.state.teams[0].active).toBe(true);
  });

  it('AC-5: pressing "Cancel" leaves the team active and sends nothing', async () => {
    backend.seed(activeTeam());
    await openManage();
    const { buttons } = await askToDeactivate();
    await act(async () => {
      buttons.find((b) => b.text === 'Cancel')?.onPress?.();
    });
    expect(activeCalls()).toHaveLength(0);
    expect(backend.state.teams[0].active).toBe(true);
    expect(screen.queryByText('Inactive', { hidden: true })).toBeNull();
    expect(screen.getByRole('switch', { name: /Slávia/, hidden: true }).props.value).toBe(true);
  });

  it('AC-6: "Deactivate" saves only the active flag of that team (no owner or user id) and marks the row "Inactive"', async () => {
    backend.seed(activeTeam(), inactiveTeam());
    await openManage();
    await confirmDeactivate();
    expect(await screen.findAllByText('Inactive', { hidden: true })).toHaveLength(2);
    expect(activeCalls()).toHaveLength(1);
    expect(activeCalls()[0][1]).toEqual({ p_team: 'a1', p_active: false });
    expect(backend.state.teams.find((t) => t.id === 'a1')?.active).toBe(false);
  });

  it('AC-6: after returning to My Teams the deactivated team is no longer listed there', async () => {
    backend.seed(activeTeam(), team({ id: 'a2', place: 'Zlaté Piesky', court: '4' }));
    await openMyTeams();
    await screen.findByText('Slávia/3', { hidden: true });
    await fireEvent.press(screen.getByRole('button', { name: 'Manage Teams', hidden: true }));
    await confirmDeactivate();
    await screen.findByText('Inactive', { hidden: true });
    await act(async () => {
      router.back();
    });
    expect(await screen.findByText('Zlaté Piesky/4', { hidden: true })).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('Slávia/3', { hidden: true })).toBeNull());
  });

  it('AC-7: switching an inactive team on saves it without a question and removes the "Inactive" mark', async () => {
    backend.seed(inactiveTeam());
    await openManage();
    await screen.findByText('Inactive', { hidden: true });
    await toggle(/Draždiak/);
    await waitFor(() => expect(screen.queryByText('Inactive', { hidden: true })).toBeNull());
    expect(alertSpy).not.toHaveBeenCalled();
    expect(activeCalls()).toHaveLength(1);
    expect(activeCalls()[0][1]).toEqual({ p_team: 'i1', p_active: true });
    expect(backend.state.teams[0].active).toBe(true);
  });

  it('AC-7: the reactivated team is listed on My Teams again', async () => {
    backend.seed(inactiveTeam());
    await openMyTeams();
    await screen.findByTestId('teams-empty', { hidden: true });
    await fireEvent.press(screen.getByRole('button', { name: 'Manage Teams', hidden: true }));
    await screen.findByText('Inactive', { hidden: true });
    await toggle(/Draždiak/);
    await waitFor(() => expect(screen.queryByText('Inactive', { hidden: true })).toBeNull());
    await act(async () => {
      router.back();
    });
    expect(await screen.findByText('Draždiak/1', { hidden: true })).toBeTruthy();
  });

  it.each(['reject', 'error'] as const)(
    'AC-8: when deactivating fails (%s) a friendly error is shown, the team stays active and I can try again',
    async (failure) => {
      backend.seed(activeTeam());
      await openManage();
      backend.state.saveFails = failure;
      await confirmDeactivate();
      const error = await screen.findByTestId('manage-save-error', { hidden: true });
      expect(String(error.props.children)).not.toMatch(/secret|TypeError|Network request failed|XX000/i);
      expect(screen.queryByText('Inactive', { hidden: true })).toBeNull();
      expect(backend.state.teams[0].active).toBe(true);
      expect(screen.getByRole('switch', { name: /Slávia/, hidden: true }).props.value).toBe(true);

      backend.state.saveFails = false;
      alertSpy.mockClear();
      await toggle(/Slávia/);
      const buttons = (alertSpy.mock.calls[0][2] ?? []) as AlertButton[];
      await act(async () => {
        buttons.find((b) => b.text === 'Deactivate')?.onPress?.();
      });
      expect(await screen.findByText('Inactive', { hidden: true })).toBeTruthy();
      expect(backend.state.teams[0].active).toBe(false);
    },
  );

  it('AC-8: when reactivating fails the team stays inactive, with an error, and a retry works', async () => {
    backend.seed(inactiveTeam());
    await openManage();
    await screen.findByText('Inactive', { hidden: true });
    backend.state.saveFails = 'reject';
    await toggle(/Draždiak/);
    expect(await screen.findByTestId('manage-save-error', { hidden: true })).toBeTruthy();
    expect(screen.getByText('Inactive', { hidden: true })).toBeTruthy();
    expect(backend.state.teams[0].active).toBe(false);

    backend.state.saveFails = false;
    await toggle(/Draždiak/);
    await waitFor(() => expect(screen.queryByText('Inactive', { hidden: true })).toBeNull());
    expect(backend.state.teams[0].active).toBe(true);
  });
});
