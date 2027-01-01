import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { backend, ME, pickerControl, SOMEONE_ELSE, team } from '../../helpers/teamsMock';

const APP_DIR = './src/app';

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/teamsMock').backend.client,
}));
jest.mock('@react-native-community/datetimepicker', () => require('../../helpers/teamsMock').pickerModule());

beforeEach(() => {
  backend.reset();
});

// Times and place names differ between the teams, so every query matches one row only.
const activeTeam = () =>
  team({
    id: 'a1',
    place: 'Slávia',
    court: '3',
    season: 'summer',
    year: 2026,
    weekday: 1,
    start_time: '18:00:00',
    end_time: '19:30:00',
    season_start: '2026-05-01',
    season_end: '2026-09-30',
    total_charge: 40,
    charge_per_person: 8,
  });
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
    season_start: '2025-11-01',
    season_end: '2026-02-28',
    total_charge: 30,
    charge_per_person: 6,
    active: false,
  });
const playedOnly = () =>
  team({
    id: 'p1',
    place: 'Patrónka',
    court: '2',
    owner_id: SOMEONE_ELSE,
    member_ids: [SOMEONE_ELSE, ME],
    start_time: '17:00:00',
    end_time: '17:45:00',
  });

// REQ-74: the schedule is now saved together with the charges by update_team_details (replaces update_team_schedule).
const scheduleCalls = () => backend.rpc.mock.calls.filter(([name]) => name === 'update_team_details');

const timeOf = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(2026, 0, 15, h, m);
};
const dateOf = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0);
};

async function pick(field: RegExp, date: Date) {
  pickerControl.next = date;
  await fireEvent.press(screen.getByRole('button', { name: field, hidden: true }));
  const confirm = screen.queryByRole('button', { name: 'Confirm picker', hidden: true });
  if (confirm) await fireEvent.press(confirm);
}

async function openManage() {
  await renderRouter(APP_DIR, { initialUrl: '/manage-teams' });
}

/** Opens the Edit team screen of the team whose row button matches `button` (REQ-74: "Edit team: <season>, <place>"). */
async function openEdit(button: RegExp) {
  await openManage();
  await fireEvent.press(await screen.findByRole('button', { name: button, hidden: true }));
  await screen.findByRole('button', { name: 'Save', hidden: true });
}

const EDIT_SLAVIA = /^Edit team.*Slávia/;
const EDIT_DRAZDIAK = /^Edit team.*Draždiak/;

async function tapSave() {
  await fireEvent.press(screen.getByRole('button', { name: 'Save', hidden: true }));
}

const SCHEDULE_KEYS = [
  'p_charge_per_person',
  'p_end_time',
  'p_season_end',
  'p_season_start',
  'p_start_time',
  'p_team',
  'p_total_charge',
  'p_weekday',
];

describe('REQ-58: Edit the schedule of an owned team in Manage Teams', () => {
  it('AC-1: tapping an owned active team opens an edit screen with "Save" and the current values filled in', async () => {
    backend.seed(activeTeam(), inactiveTeam());
    await openEdit(EDIT_SLAVIA);
    expect(screen.getByRole('button', { name: 'Save', hidden: true })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Monday', hidden: true }).props.accessibilityState).toMatchObject({
      checked: true,
    });
    expect(screen.getByRole('radio', { name: 'Tuesday', hidden: true }).props.accessibilityState).toMatchObject({
      checked: false,
    });
    expect(screen.getByRole('button', { name: 'Start time, 18:00', hidden: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'End time, 19:30', hidden: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Season start date, 2026-05-01', hidden: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Season end date, 2026-09-30', hidden: true })).toBeTruthy();
  });

  it('AC-1: an inactive owned team can be opened too, filled with its own values', async () => {
    backend.seed(activeTeam(), inactiveTeam());
    await openEdit(EDIT_DRAZDIAK);
    expect(screen.getByRole('radio', { name: 'Wednesday', hidden: true }).props.accessibilityState).toMatchObject({
      checked: true,
    });
    expect(screen.getByRole('button', { name: 'Start time, 20:00', hidden: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'End time, 21:30', hidden: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Season start date, 2025-11-01', hidden: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Season end date, 2026-02-28', hidden: true })).toBeTruthy();
  });

  it('AC-2: season, year, place and court cannot be edited, the charges can (REQ-74), and there is no active switch', async () => {
    backend.seed(activeTeam());
    await openEdit(EDIT_SLAVIA);
    // Only text inputs count (they have onChangeText); read-only text may carry any label.
    for (const label of ['Season', 'Year', 'Place', 'Court']) {
      const inputs = screen
        .queryAllByLabelText(label, { hidden: true })
        .filter((el) => typeof el.props.onChangeText === 'function');
      expect(inputs).toHaveLength(0);
    }
    expect(screen.getByLabelText(/^Total court charge/, { hidden: true })).toBeTruthy();
    expect(screen.getByLabelText(/^Charge per person/, { hidden: true })).toBeTruthy();
    expect(screen.queryByRole('radio', { name: 'Winter', hidden: true })).toBeNull();
    expect(screen.queryByRole('radio', { name: 'Summer', hidden: true })).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('AC-3: saving a valid change updates exactly that team with the five schedule values and returns to Manage Teams', async () => {
    backend.seed(activeTeam(), inactiveTeam());
    await openEdit(EDIT_SLAVIA);
    await fireEvent.press(screen.getByRole('radio', { name: 'Tuesday', hidden: true }));
    await pick(/^Start time/, timeOf('19:00'));
    await pick(/^End time/, timeOf('20:30'));
    await pick(/^Season start date/, dateOf('2026-06-01'));
    await pick(/^Season end date/, dateOf('2026-10-31'));
    await tapSave();

    // Back on Manage Teams, showing the new values.
    expect(await screen.findByText('Tuesday', { hidden: true })).toBeTruthy();
    expect(screen.getByText('19:00 - 20:30', { hidden: true })).toBeTruthy();
    expect(screen).toHavePathname('/manage-teams');
    expect(screen.queryByRole('button', { name: 'Save', hidden: true })).toBeNull();

    expect(scheduleCalls()).toHaveLength(1);
    const args = scheduleCalls()[0][1] as Record<string, unknown>;
    expect(Object.keys(args).sort()).toEqual(SCHEDULE_KEYS);
    expect(args.p_team).toBe('a1');
    expect(Number(args.p_weekday)).toBe(2);
    expect(String(args.p_start_time)).toMatch(/^19:00(:00)?$/);
    expect(String(args.p_end_time)).toMatch(/^20:30(:00)?$/);
    expect(args.p_season_start).toBe('2026-06-01');
    expect(args.p_season_end).toBe('2026-10-31');
    expect(args.p_total_charge).toBe(40);
    expect(args.p_charge_per_person).toBe(8);

    // Nothing else changed, and the other team is untouched.
    const saved = backend.state.teams.find((t) => t.id === 'a1');
    expect(saved).toMatchObject({
      owner_id: ME,
      place: 'Slávia',
      court: '3',
      season: 'summer',
      year: 2026,
      active: true,
      weekday: 2,
    });
    expect(backend.state.teams.find((t) => t.id === 'i1')).toMatchObject({
      weekday: 3,
      start_time: '20:00:00',
      end_time: '21:30:00',
      season_start: '2025-11-01',
      season_end: '2026-02-28',
      active: false,
    });
  });

  it('AC-3: editing an inactive team keeps it inactive', async () => {
    backend.seed(activeTeam(), inactiveTeam());
    await openEdit(EDIT_DRAZDIAK);
    await pick(/^End time/, timeOf('22:00'));
    await tapSave();
    expect(await screen.findByText('20:00 - 22:00', { hidden: true })).toBeTruthy();
    expect(backend.state.teams.find((t) => t.id === 'i1')?.active).toBe(false);
    expect(screen.getAllByText('Inactive', { hidden: true })).toHaveLength(1);
  });

  it('AC-4: after a change, My Teams shows the new day and times of that team', async () => {
    backend.seed(activeTeam());
    await openEdit(EDIT_SLAVIA);
    await fireEvent.press(screen.getByRole('radio', { name: 'Friday', hidden: true }));
    await pick(/^Start time/, timeOf('19:00'));
    await pick(/^End time/, timeOf('20:30'));
    await tapSave();
    await screen.findByText('19:00 - 20:30', { hidden: true });
    await act(async () => {
      router.navigate('/my-teams');
    });
    expect(await screen.findByText('Fri')).toBeTruthy();
    expect(screen.getByText('19:00 - 20:30')).toBeTruthy();
    expect(screen.queryByText('Mon')).toBeNull();
    expect(screen.queryByText('18:00 - 19:30')).toBeNull();
  });

  it.each([
    ['equal to', '18:00'],
    ['before', '17:00'],
  ])(
    'AC-5: an end time %s the start time shows the Add Team error next to the end time and saves nothing',
    async (_name, end) => {
      backend.seed(activeTeam());
      await openEdit(EDIT_SLAVIA);
      await pick(/^End time/, timeOf(end));
      await tapSave();
      const error = await screen.findByTestId('error-endTime', { hidden: true });
      expect(String(error.props.children)).toBe('The end time must be after the start time.');
      expect(scheduleCalls()).toHaveLength(0);
      expect(screen.getByRole('button', { name: 'Save', hidden: true })).toBeTruthy();
      expect(backend.state.teams[0].end_time).toBe('19:30:00');
    },
  );

  it('AC-5: a season end date before the season start date shows the Add Team error next to it and saves nothing', async () => {
    backend.seed(activeTeam());
    await openEdit(EDIT_SLAVIA);
    await pick(/^Season end date/, dateOf('2026-04-30'));
    await tapSave();
    const error = await screen.findByTestId('error-seasonEnd', { hidden: true });
    expect(String(error.props.children)).toBe('The season end date cannot be before the start date.');
    expect(scheduleCalls()).toHaveLength(0);
    expect(backend.state.teams[0].season_end).toBe('2026-09-30');
  });

  it('AC-5: a season end date equal to the season start date is valid', async () => {
    backend.seed(activeTeam());
    await openEdit(EDIT_SLAVIA);
    await pick(/^Season end date/, dateOf('2026-05-01'));
    await tapSave();
    await waitFor(() => expect(scheduleCalls()).toHaveLength(1));
    expect((scheduleCalls()[0][1] as Record<string, unknown>).p_season_end).toBe('2026-05-01');
    expect(screen.queryByTestId('error-seasonEnd', { hidden: true })).toBeNull();
    expect(backend.state.teams[0].season_end).toBe('2026-05-01');
  });

  it('AC-6: unchanged values cannot be saved (REQ-74): Save is disabled and pressing it sends nothing', async () => {
    backend.seed(activeTeam());
    await openEdit(EDIT_SLAVIA);
    const save = screen.getByRole('button', { name: 'Save', hidden: true });
    expect(save.props.accessibilityState?.disabled).toBe(true);
    await tapSave();
    expect(scheduleCalls()).toHaveLength(0);
    expect(screen).toHavePathname('/edit-team');
  });

  it.each(['reject', 'error'] as const)(
    'AC-7: when saving fails (%s) a friendly message is shown, the entered values stay, and pressing "Save" again retries',
    async (failure) => {
      backend.seed(activeTeam());
      await openEdit(EDIT_SLAVIA);
      await fireEvent.press(screen.getByRole('radio', { name: 'Thursday', hidden: true }));
      await pick(/^End time/, timeOf('20:15'));
      backend.state.saveFails = failure;
      await tapSave();

      const message = await screen.findByTestId('save-error', { hidden: true });
      const text = String(message.props.children);
      expect(text.trim().length).toBeGreaterThan(0);
      expect(text).not.toMatch(/secret|TypeError|Network request failed|XX000|internal/i);
      expect(screen.getByRole('radio', { name: 'Thursday', hidden: true }).props.accessibilityState).toMatchObject({
        checked: true,
      });
      expect(screen.getByRole('button', { name: 'End time, 20:15', hidden: true })).toBeTruthy();
      expect(screen).not.toHavePathname('/manage-teams');
      expect(backend.state.teams[0].weekday).toBe(1);

      backend.state.saveFails = false;
      await tapSave();
      expect(await screen.findByText('18:00 - 20:15', { hidden: true })).toBeTruthy();
      expect(scheduleCalls()).toHaveLength(2);
      expect(backend.state.teams[0]).toMatchObject({ weekday: 4, end_time: '20:15' });
      expect(screen).toHavePathname('/manage-teams');
    },
  );

  it('AC-8: Manage Teams offers one Edit team entry for each owned team, none for a team I only play in, and no "Edit schedule"', async () => {
    backend.seed(activeTeam(), inactiveTeam(), playedOnly());
    await openManage();
    await screen.findByText('Slávia/3', { hidden: true });
    expect(screen.getAllByRole('button', { name: /^Edit team/, hidden: true })).toHaveLength(2);
    expect(screen.queryAllByRole('button', { name: /Edit schedule/, hidden: true })).toHaveLength(0);
    expect(screen.queryByText('Patrónka/2', { hidden: true })).toBeNull();
    expect(screen.queryByRole('button', { name: /Edit team.*Patrónka/, hidden: true })).toBeNull();
  });

  it('AC-8: My Teams has no edit entry for a team I only play in', async () => {
    backend.seed(playedOnly(), activeTeam());
    await renderRouter(APP_DIR, { initialUrl: '/my-teams' });
    await screen.findByText('Patrónka/2', { hidden: true });
    expect(screen.queryByRole('button', { name: /^Edit (schedule|team)/, hidden: true })).toBeNull();
    // Guard against a vacuous pass: the edit entry exists on Manage Teams for my own team.
    await act(async () => {
      router.navigate('/manage-teams');
    });
    expect(await screen.findByRole('button', { name: EDIT_SLAVIA, hidden: true })).toBeTruthy();
  });
});
