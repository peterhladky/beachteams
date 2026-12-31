import { Alert, type AlertButton } from 'react-native';
import { act } from '@testing-library/react-native';
import { router } from 'expo-router';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { backend, ME, pickerControl, SOMEONE_ELSE, team } from '../../helpers/teamsMock';

const APP_DIR = './src/app';

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/teamsMock').backend.client,
}));
jest.mock('@react-native-community/datetimepicker', () => require('../../helpers/teamsMock').pickerModule());

const PETER = { id: 'u-peter', username: 'Peter' };
const ZORA = { id: 'u-zora', username: 'Zora' };
const IVANA = { id: 'ext-ivana', name: 'Ivana' };
const ANTON = { id: 'u-anton', username: 'Anton' };
const BOBBY = { id: 'u-bobby', username: 'Bobby' };

const TOTAL = 'Total court charge (EUR, optional)';
const PER_PERSON = 'Charge per person (EUR, optional)';

// Active team and inactive team: every value a single-match query reads differs between them.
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
    member_ids: [ME, PETER.id],
    externals: [{ id: IVANA.id, name: IVANA.name, kind: 'whatsapp', value: '+421900123456' }],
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
    member_ids: [ME, ZORA.id],
    active: false,
  });
const playedOnly = () =>
  team({
    id: 'p1',
    place: 'Patrónka',
    court: '2',
    weekday: 5,
    start_time: '17:00:00',
    end_time: '17:45:00',
    owner_id: SOMEONE_ELSE,
    member_ids: [SOMEONE_ELSE, ME, 'u-x1', 'u-x2'],
  });

let alertSpy: jest.SpyInstance;

beforeEach(() => {
  jest.useFakeTimers();
  backend.reset();
  backend.state.usernames = { [ME]: 'Olga', [PETER.id]: PETER.username, [ZORA.id]: ZORA.username, 'u-x1': 'Xenia' };
  backend.state.directory = [ANTON, BOBBY];
  backend.seed(activeTeam(), inactiveTeam(), playedOnly());
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const TECHNICAL = /secret-detail|internal|TypeError|Network request failed|XX000|rpc|update_team|team_roster/i;
const EDIT_A = /^Edit team.*Slávia/;
const EDIT_I = /^Edit team.*Draždiak/;

const timeOf = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(2026, 0, 15, h, m);
};
const dateOf = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0);
};

async function settle() {
  await act(async () => {
    jest.advanceTimersByTime(1500);
  });
}

async function pick(field: RegExp, date: Date) {
  pickerControl.next = date;
  await fireEvent.press(screen.getByRole('button', { name: field, hidden: true }));
  const confirm = screen.queryByRole('button', { name: 'Confirm picker', hidden: true });
  if (confirm) await fireEvent.press(confirm);
}

async function openManage() {
  await renderRouter(APP_DIR, { initialUrl: '/manage-teams' });
}

/** Opens Edit team from the row details area and waits until the member list is loaded (`wait` = a member name). */
async function openEdit(button: RegExp = EDIT_A, wait: string = PETER.username) {
  await openManage();
  await fireEvent.press(await screen.findByRole('button', { name: button, hidden: true }));
  await screen.findByRole('header', { name: 'Edit team', hidden: true });
  await screen.findByText(wait, { hidden: true });
  await screen.findByRole('button', { name: 'Save', hidden: true });
}

const saveButton = () => screen.getByRole('button', { name: 'Save', hidden: true });
const saveDisabled = () => saveButton().props.accessibilityState?.disabled === true;
async function tapSave() {
  await fireEvent.press(saveButton());
  await settle();
}
const removeBtn = (name: string) => screen.queryByRole('button', { name: 'Remove ' + name, hidden: true });
const radio = (name: string) => screen.getByRole('radio', { name, hidden: true });
const checked = (name: string) => radio(name).props.accessibilityState?.checked === true;
const chargeInput = (label: string) => screen.getByLabelText(label, { hidden: true });

async function chooseToAdd(query: string, name: string) {
  await fireEvent.changeText(screen.getByLabelText('Members', { hidden: true }), query);
  await settle();
  await fireEvent.press(await screen.findByRole('button', { name, hidden: true }));
}
async function markForRemoval(name: string) {
  alertSpy.mockClear();
  await fireEvent.press(removeBtn(name)!);
  const buttons = (alertSpy.mock.calls[0][2] ?? []) as AlertButton[];
  await act(async () => {
    buttons.find((b) => b.text === 'Remove')?.onPress?.();
  });
}

const detailCalls = () => backend.rpc.mock.calls.filter(([name]) => name === 'update_team_details');
const memberCalls = () => backend.rpc.mock.calls.filter(([name]) => name === 'update_team_members');
const WRITE_RPCS = ['update_team_details', 'update_team_members', 'add_team_members', 'update_team_schedule', 'set_team_active'];
const writeCalls = () => backend.rpc.mock.calls.filter(([name]) => WRITE_RPCS.includes(name));
const stored = (id: string) => backend.state.teams.find((t) => t.id === id)!;

describe('REQ-74: Edit team data and members on one Edit team screen with one Save', () => {
  describe('AC-1: tapping a row opens Edit team with the current values and the members', () => {
    it('AC-1: the details area of an active team opens "Edit team" showing its weekday, times, season dates, charges and members', async () => {
      await openEdit(EDIT_A);
      expect(screen).toHavePathname('/edit-team');
      expect(screen).toHaveSearchParams({ id: 'a1' });
      expect(screen.getByRole('header', { name: 'Edit team', hidden: true })).toBeTruthy();
      expect(checked('Monday')).toBe(true);
      expect(checked('Tuesday')).toBe(false);
      expect(screen.getByRole('button', { name: 'Start time, 18:00', hidden: true })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'End time, 19:30', hidden: true })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Season start date, 2026-05-01', hidden: true })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Season end date, 2026-09-30', hidden: true })).toBeTruthy();
      expect(Number(chargeInput(TOTAL).props.value)).toBe(40);
      expect(Number(chargeInput(PER_PERSON).props.value)).toBe(8);
      // Members with the Remove and add-member functions of REQ-47 / REQ-46.
      expect(screen.getByText('Olga', { hidden: true })).toBeTruthy();
      expect(screen.getByText(IVANA.name, { hidden: true })).toBeTruthy();
      expect(removeBtn(PETER.username)).toBeTruthy();
      expect(removeBtn(IVANA.name)).toBeTruthy();
      expect(removeBtn('Olga')).toBeNull();
      expect(screen.getByLabelText('Members', { hidden: true })).toBeTruthy();
    });

    it('AC-1: the details area of an inactive team opens "Edit team" for that team with its own values', async () => {
      await openEdit(EDIT_I, ZORA.username);
      expect(screen).toHavePathname('/edit-team');
      expect(screen).toHaveSearchParams({ id: 'i1' });
      expect(screen.getByRole('header', { name: 'Edit team', hidden: true })).toBeTruthy();
      expect(checked('Wednesday')).toBe(true);
      expect(screen.getByRole('button', { name: 'Start time, 20:00', hidden: true })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'End time, 21:30', hidden: true })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Season start date, 2025-11-01', hidden: true })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Season end date, 2026-02-28', hidden: true })).toBeTruthy();
      expect(Number(chargeInput(TOTAL).props.value)).toBe(30);
      expect(Number(chargeInput(PER_PERSON).props.value)).toBe(6);
      expect(removeBtn(ZORA.username)).toBeTruthy();
      expect(screen.queryByText(PETER.username, { hidden: true })).toBeNull();
      expect(screen.getByLabelText('Members', { hidden: true })).toBeTruthy();
    });

    it('AC-1: a team without charges shows empty charge fields', async () => {
      backend.state.teams.find((t) => t.id === 'i1')!.total_charge = null;
      backend.state.teams.find((t) => t.id === 'i1')!.charge_per_person = null;
      await openEdit(EDIT_I, ZORA.username);
      expect(chargeInput(TOTAL).props.value).toBe('');
      expect(chargeInput(PER_PERSON).props.value).toBe('');
    });

    it('AC-1: when the team cannot be loaded a friendly error with "Try again" is shown, and "Try again" loads it', async () => {
      await openManage();
      const entry = await screen.findByRole('button', { name: EDIT_A, hidden: true });
      backend.state.listFails = 'reject';
      await fireEvent.press(entry);
      expect(await screen.findByTestId('edit-load-error', { hidden: true })).toBeTruthy();
      expect(screen.queryByText(TECHNICAL, { hidden: true })).toBeNull();
      backend.state.listFails = false;
      await fireEvent.press(screen.getByRole('button', { name: 'Try again', hidden: true }));
      expect(await screen.findByText(PETER.username, { hidden: true })).toBeTruthy();
      expect(screen.queryByTestId('edit-load-error', { hidden: true })).toBeNull();
    });
  });

  describe('AC-2: Manage Teams rows have no extra buttons, the Active switch still works', () => {
    it('AC-2: no row has an "Edit schedule" button or a separate "Edit team" button, each row still has the Active switch', async () => {
      await openManage();
      await screen.findByRole('button', { name: EDIT_A, hidden: true });
      expect(screen.queryAllByRole('button', { name: /Edit schedule/, hidden: true })).toHaveLength(0);
      expect(screen.queryAllByRole('button', { name: /Add members/, hidden: true })).toHaveLength(0);
      expect(screen.queryByText(/Edit schedule/, { hidden: true })).toBeNull();
      // One button named "Edit team ..." per owned row: the details area itself.
      expect(screen.getAllByRole('button', { name: /^Edit team/, hidden: true })).toHaveLength(2);
      expect(screen.getByRole('button', { name: EDIT_I, hidden: true })).toBeTruthy();
      expect(screen.getAllByRole('switch', { name: /^Active/, hidden: true })).toHaveLength(2);
      expect(screen.queryByText('Patrónka/2', { hidden: true })).toBeNull();
    });

    it('AC-2: switching an inactive team on activates it and the Edit team screen does not open', async () => {
      await openManage();
      const sw = await screen.findByRole('switch', { name: /Active.*Draždiak/, hidden: true });
      await fireEvent(sw, 'valueChange', true);
      await waitFor(() => expect(stored('i1').active).toBe(true));
      expect(screen).toHavePathname('/manage-teams');
      expect(screen.queryByRole('header', { name: 'Edit team', hidden: true })).toBeNull();
    });

    it('AC-2: switching an active team off deactivates it after the question, and the Edit team screen does not open', async () => {
      await openManage();
      const sw = await screen.findByRole('switch', { name: /Active.*Slávia/, hidden: true });
      await fireEvent(sw, 'valueChange', false);
      expect(alertSpy).toHaveBeenCalledTimes(1);
      expect(alertSpy.mock.calls[0][0]).toBe('Deactivate this team?');
      const buttons = (alertSpy.mock.calls[0][2] ?? []) as AlertButton[];
      await act(async () => {
        buttons.find((b) => b.text === 'Deactivate')?.onPress?.();
      });
      await waitFor(() => expect(stored('a1').active).toBe(false));
      expect(screen).toHavePathname('/manage-teams');
      expect(screen.queryByRole('header', { name: 'Edit team', hidden: true })).toBeNull();
    });
  });

  describe('AC-3: season, year and place are read-only', () => {
    it('AC-3: season, year and place are shown as text and there is no input to change them', async () => {
      await openEdit(EDIT_A);
      expect(screen.queryAllByText(/S\/26|summer/i, { hidden: true }).length).toBeGreaterThan(0);
      expect(screen.queryAllByText(/Slávia/, { hidden: true }).length).toBeGreaterThan(0);
      // Only text inputs count (they have onChangeText); read-only text may carry any label.
      const inputsLabelled = (label: string) =>
        screen
          .queryAllByLabelText(label, { hidden: true })
          .filter((el) => typeof el.props.onChangeText === 'function');
      for (const label of ['Season', 'Year', 'Place', 'Court']) expect(inputsLabelled(label)).toHaveLength(0);
      // The team values that stay editable: both charges.
      expect(inputsLabelled(TOTAL)).toHaveLength(1);
      expect(inputsLabelled(PER_PERSON)).toHaveLength(1);
      expect(screen.queryByRole('radio', { name: 'Winter', hidden: true })).toBeNull();
      expect(screen.queryByRole('radio', { name: 'Summer', hidden: true })).toBeNull();
      // Manage Teams stays mounted underneath and owns the "Active: ..." switches; ignore those.
      expect(screen.queryAllByRole('switch', { name: /^(?!Active)/, hidden: true })).toHaveLength(0);
    });
  });

  describe('AC-4: Save is enabled only after a change', () => {
    it('AC-4: Save is disabled after loading and pressing it sends nothing', async () => {
      await openEdit(EDIT_A);
      expect(saveDisabled()).toBe(true);
      await tapSave();
      expect(writeCalls()).toHaveLength(0);
      expect(screen).toHavePathname('/edit-team');
    });

    it.each([
      ['weekday', async () => fireEvent.press(radio('Tuesday'))],
      ['start time', async () => pick(/^Start time/, timeOf('17:00'))],
      ['end time', async () => pick(/^End time/, timeOf('20:00'))],
      ['season start date', async () => pick(/^Season start date/, dateOf('2026-06-01'))],
      ['season end date', async () => pick(/^Season end date/, dateOf('2026-10-31'))],
      ['total court charge', async () => fireEvent.changeText(chargeInput(TOTAL), '45')],
      ['charge per person', async () => fireEvent.changeText(chargeInput(PER_PERSON), '9')],
    ])('AC-4: changing the %s enables Save', async (_name, change) => {
      await openEdit(EDIT_A);
      expect(saveDisabled()).toBe(true);
      await change();
      expect(saveDisabled()).toBe(false);
    });

    it('AC-4: changing a value back to what it was disables Save again', async () => {
      await openEdit(EDIT_A);
      await fireEvent.press(radio('Tuesday'));
      expect(saveDisabled()).toBe(false);
      await fireEvent.press(radio('Monday'));
      expect(saveDisabled()).toBe(true);
    });

    it('AC-4: marking a member for removal enables Save', async () => {
      await openEdit(EDIT_A);
      await markForRemoval(PETER.username);
      expect(saveDisabled()).toBe(false);
    });

    it('AC-4: adding a member enables Save', async () => {
      await openEdit(EDIT_A);
      await chooseToAdd('an', 'Anton');
      expect(saveDisabled()).toBe(false);
    });
  });

  describe('AC-5: leaving without Save changes nothing', () => {
    it('AC-5: after changing values, marking a removal and adding a member, leaving sends nothing, asks nothing and changes nothing', async () => {
      await openEdit(EDIT_A);
      await fireEvent.press(radio('Tuesday'));
      await fireEvent.changeText(chargeInput(TOTAL), '99');
      await markForRemoval(PETER.username);
      await chooseToAdd('an', 'Anton');
      alertSpy.mockClear();
      await act(async () => {
        router.back();
      });
      await waitFor(() => expect(screen).toHavePathname('/manage-teams'));
      await settle();

      expect(writeCalls()).toHaveLength(0);
      expect(alertSpy).not.toHaveBeenCalled(); // no "discard changes?" question
      expect(stored('a1')).toMatchObject({ weekday: 1, start_time: '18:00:00', total_charge: 40, charge_per_person: 8 });
      expect(stored('a1').member_ids).toEqual([ME, PETER.id]);
      expect(stored('a1').externals?.map((e) => e.id)).toEqual([IVANA.id]);

      // Reopening shows the stored values again, not the discarded entries.
      await fireEvent.press(await screen.findByRole('button', { name: EDIT_A, hidden: true }));
      await screen.findByText(PETER.username, { hidden: true });
      expect(checked('Monday')).toBe(true);
      expect(Number(chargeInput(TOTAL).props.value)).toBe(40);
      expect(removeBtn(PETER.username)).toBeTruthy();
      expect(removeBtn('Anton')).toBeNull();
      expect(saveDisabled()).toBe(true);
    });
  });

  describe('AC-6: one Save stores team data and member changes', () => {
    it('AC-6: Save updates exactly this team, stores the additions and removals, and My Teams shows the new data', async () => {
      await openEdit(EDIT_A);
      await fireEvent.press(radio('Tuesday'));
      await pick(/^Start time/, timeOf('19:00'));
      await pick(/^End time/, timeOf('20:30'));
      await pick(/^Season start date/, dateOf('2026-06-01'));
      await pick(/^Season end date/, dateOf('2026-10-31'));
      await fireEvent.changeText(chargeInput(TOTAL), '45.50');
      await fireEvent.changeText(chargeInput(PER_PERSON), '9');
      await markForRemoval(PETER.username);
      await markForRemoval(IVANA.name);
      await chooseToAdd('an', 'Anton');
      await tapSave();
      await waitFor(() => expect(memberCalls()).toHaveLength(1));

      expect(detailCalls()).toHaveLength(1);
      const details =detailCalls()[0][1] as Record<string, unknown>;
      expect(Object.keys(details).sort()).toEqual([
        'p_charge_per_person',
        'p_end_time',
        'p_season_end',
        'p_season_start',
        'p_start_time',
        'p_team',
        'p_total_charge',
        'p_weekday',
      ]);
      expect(details.p_team).toBe('a1');
      expect(Number(details.p_weekday)).toBe(2);
      expect(String(details.p_start_time)).toMatch(/^19:00(:00)?$/);
      expect(String(details.p_end_time)).toMatch(/^20:30(:00)?$/);
      expect(details.p_season_start).toBe('2026-06-01');
      expect(details.p_season_end).toBe('2026-10-31');
      expect(details.p_total_charge).toBe(45.5);
      expect(details.p_charge_per_person).toBe(9);

      expect(memberCalls()).toHaveLength(1);
      expect(memberCalls()[0][1]).toEqual({
        p_team: 'a1',
        p_add: [ANTON.id],
        p_remove_users: [PETER.id],
        p_remove_external: [IVANA.id],
      });

      expect(stored('a1')).toMatchObject({
        owner_id: ME,
        place: 'Slávia',
        court: '3',
        season: 'summer',
        year: 2026,
        active: true,
        weekday: 2,
        total_charge: 45.5,
        charge_per_person: 9,
      });
      expect(stored('a1').member_ids).toEqual([ME, ANTON.id]);
      expect(stored('a1').externals).toEqual([]);
      // The other teams are untouched.
      expect(stored('i1')).toMatchObject({ weekday: 3, start_time: '20:00:00', total_charge: 30, active: false });
      expect(stored('i1').member_ids).toEqual([ME, ZORA.id]);
      expect(stored('p1')).toMatchObject({ weekday: 5, start_time: '17:00:00' });

      // Back on Manage Teams with the new values.
      await waitFor(() => expect(screen).toHavePathname('/manage-teams'));
      expect(await screen.findByText('Tuesday', { hidden: true })).toBeTruthy();
      expect(screen.getByText('19:00 - 20:30', { hidden: true })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Save', hidden: true })).toBeNull();

      // My Teams shows the new weekday, times and member count.
      await act(async () => {
        router.navigate('/my-teams');
      });
      expect(await screen.findByText('Tue')).toBeTruthy();
      expect(screen.getByText('19:00 - 20:30')).toBeTruthy();
      expect(screen.getByText('2 players')).toBeTruthy();
      expect(screen.queryByText('Mon')).toBeNull();
      expect(screen.queryByText('18:00 - 19:30')).toBeNull();
    });

    it('AC-6: editing an inactive team keeps it inactive, and sends no member request when no member changed', async () => {
      await openEdit(EDIT_I, ZORA.username);
      await pick(/^End time/, timeOf('22:00'));
      await tapSave();
      await waitFor(() => expect(detailCalls()).toHaveLength(1));
      expect((detailCalls()[0][1] as Record<string, unknown>).p_team).toBe('i1');
      expect(memberCalls()).toHaveLength(0);
      expect(stored('i1')).toMatchObject({ active: false, end_time: '22:00' });
      expect(stored('a1')).toMatchObject({ end_time: '19:30:00', active: true });
      expect(await screen.findByText('20:00 - 22:00', { hidden: true })).toBeTruthy();
      expect(screen).toHavePathname('/manage-teams');
      expect(screen.getAllByText('Inactive', { hidden: true })).toHaveLength(1);
    });

    it('AC-6: changing only members sends no team data request', async () => {
      await openEdit(EDIT_A);
      await markForRemoval(PETER.username);
      await tapSave();
      await waitFor(() => expect(memberCalls()).toHaveLength(1));
      expect(detailCalls()).toHaveLength(0);
      expect(stored('a1').member_ids).toEqual([ME]);
      await waitFor(() => expect(screen).toHavePathname('/manage-teams'));
    });
  });

  describe('AC-7: invalid values are not sent', () => {
    it.each([
      ['equal to', '18:00'],
      ['before', '17:00'],
    ])('AC-7: an end time %s the start time shows a message, sends nothing and keeps the entries', async (_n, end) => {
      await openEdit(EDIT_A);
      await pick(/^End time/, timeOf(end));
      await chooseToAdd('an', 'Anton');
      await tapSave();
      const error = await screen.findByTestId('error-endTime', { hidden: true });
      expect(String(error.props.children)).toBe('The end time must be after the start time.');
      expect(writeCalls()).toHaveLength(0);
      expect(screen.getByRole('button', { name: `End time, ${end}`, hidden: true })).toBeTruthy();
      expect(removeBtn('Anton')).toBeTruthy();
      expect(screen).toHavePathname('/edit-team');
    });

    it('AC-7: a season end date before the season start date shows a message, sends nothing and keeps the entries', async () => {
      await openEdit(EDIT_A);
      await pick(/^Season end date/, dateOf('2026-04-30'));
      await chooseToAdd('an', 'Anton');
      await tapSave();
      const error = await screen.findByTestId('error-seasonEnd', { hidden: true });
      expect(String(error.props.children)).toBe('The season end date cannot be before the start date.');
      expect(writeCalls()).toHaveLength(0);
      expect(screen.getByRole('button', { name: 'Season end date, 2026-04-30', hidden: true })).toBeTruthy();
      expect(removeBtn('Anton')).toBeTruthy();
    });

    it.each([
      ['total court charge', '-5', TOTAL, 'error-totalCharge'],
      ['total court charge', 'abc', TOTAL, 'error-totalCharge'],
      ['total court charge', '12.345', TOTAL, 'error-totalCharge'],
      ['charge per person', '-1', PER_PERSON, 'error-chargePerPerson'],
      ['charge per person', 'ten', PER_PERSON, 'error-chargePerPerson'],
    ])('AC-7: an invalid %s "%s" shows a message, sends nothing and keeps the entry', async (_n, text, label, errorId) => {
      await openEdit(EDIT_A);
      await fireEvent.changeText(chargeInput(label), text);
      await chooseToAdd('an', 'Anton');
      await tapSave();
      const error = await screen.findByTestId(errorId, { hidden: true });
      expect(String(error.props.children)).toBe('Enter an amount of 0 or more with at most 2 decimals.');
      expect(writeCalls()).toHaveLength(0);
      expect(chargeInput(label).props.value).toBe(text);
      expect(removeBtn('Anton')).toBeTruthy();
      expect(screen).toHavePathname('/edit-team');
    });

    it('AC-7: equal season start and end dates are valid', async () => {
      await openEdit(EDIT_A);
      await pick(/^Season end date/, dateOf('2026-05-01'));
      await tapSave();
      await waitFor(() => expect(detailCalls()).toHaveLength(1));
      expect((detailCalls()[0][1] as Record<string, unknown>).p_season_end).toBe('2026-05-01');
      expect(screen.queryByTestId('error-seasonEnd', { hidden: true })).toBeNull();
      expect(stored('a1').season_end).toBe('2026-05-01');
    });

    it('AC-7: empty charges are valid and are sent as no value', async () => {
      await openEdit(EDIT_A);
      await fireEvent.changeText(chargeInput(TOTAL), '');
      await fireEvent.changeText(chargeInput(PER_PERSON), '');
      await tapSave();
      await waitFor(() => expect(detailCalls()).toHaveLength(1));
      const args = detailCalls()[0][1] as Record<string, unknown>;
      expect(args.p_total_charge).toBeNull();
      expect(args.p_charge_per_person).toBeNull();
      expect(stored('a1')).toMatchObject({ total_charge: null, charge_per_person: null });
    });

    it('AC-7: after fixing the value the next Save sends it', async () => {
      await openEdit(EDIT_A);
      await fireEvent.changeText(chargeInput(TOTAL), 'abc');
      await tapSave();
      await screen.findByTestId('error-totalCharge', { hidden: true });
      await fireEvent.changeText(chargeInput(TOTAL), '50');
      await tapSave();
      await waitFor(() => expect(detailCalls()).toHaveLength(1));
      expect((detailCalls()[0][1] as Record<string, unknown>).p_total_charge).toBe(50);
    });
  });

  describe('AC-8: a failed save shows one friendly error, keeps the entries, and Save retries', () => {
    it.each([
      ['no network', 'reject' as const],
      ['a server error', 'error' as const],
    ])('AC-8: when saving the team data fails (%s) one friendly error is shown, entries stay, and Save again retries', async (_n, mode) => {
      await openEdit(EDIT_A);
      await fireEvent.press(radio('Thursday'));
      await pick(/^End time/, timeOf('20:15'));
      await chooseToAdd('an', 'Anton');
      backend.state.detailsFails = mode;
      await tapSave();

      const message = await screen.findByTestId('save-error', { hidden: true });
      expect(String(message.props.children).trim().length).toBeGreaterThan(0);
      expect(screen.getAllByRole('alert', { hidden: true })).toHaveLength(1);
      expect(screen.queryByText(TECHNICAL, { hidden: true })).toBeNull();
      expect(screen).toHavePathname('/edit-team');
      expect(checked('Thursday')).toBe(true);
      expect(screen.getByRole('button', { name: 'End time, 20:15', hidden: true })).toBeTruthy();
      expect(removeBtn('Anton')).toBeTruthy();
      expect(stored('a1')).toMatchObject({ weekday: 1, end_time: '19:30:00' });

      backend.state.detailsFails = false;
      await tapSave();
      await waitFor(() => expect(screen).toHavePathname('/manage-teams'));
      expect(stored('a1')).toMatchObject({ weekday: 4, end_time: '20:15' });
      expect(stored('a1').member_ids).toEqual([ME, PETER.id, ANTON.id]);
      expect(detailCalls()).toHaveLength(2);
    });

    it.each([
      ['no network', 'reject' as const],
      ['a server error', 'error' as const],
    ])('AC-8: when saving the member changes fails (%s) one friendly error is shown, entries stay, and Save again retries', async (_n, mode) => {
      await openEdit(EDIT_A);
      await fireEvent.press(radio('Thursday'));
      await markForRemoval(PETER.username);
      await chooseToAdd('an', 'Anton');
      backend.state.membersFails = mode;
      await tapSave();

      await screen.findByTestId('save-error', { hidden: true });
      expect(screen.getAllByRole('alert', { hidden: true })).toHaveLength(1);
      expect(screen.queryByText(TECHNICAL, { hidden: true })).toBeNull();
      expect(screen).toHavePathname('/edit-team');
      expect(checked('Thursday')).toBe(true);
      expect(removeBtn(PETER.username)).toBeNull(); // still marked for removal
      expect(removeBtn('Anton')).toBeTruthy(); // still chosen
      expect(stored('a1').member_ids).toEqual([ME, PETER.id]);

      backend.state.membersFails = false;
      await tapSave();
      await waitFor(() => expect(screen).toHavePathname('/manage-teams'));
      expect(stored('a1').member_ids).toEqual([ME, ANTON.id]);
      expect(stored('a1').weekday).toBe(4);
      expect(memberCalls()).toHaveLength(2);
    });

    it('AC-8: after the team data was stored and the members failed, the retry does not send the team data again', async () => {
      await openEdit(EDIT_A);
      await fireEvent.press(radio('Thursday'));
      await chooseToAdd('an', 'Anton');
      backend.state.membersFails = 'reject';
      await tapSave();
      await screen.findByTestId('save-error', { hidden: true });
      expect(detailCalls()).toHaveLength(1);
      backend.state.membersFails = false;
      await tapSave();
      await waitFor(() => expect(screen).toHavePathname('/manage-teams'));
      expect(detailCalls()).toHaveLength(1);
      expect(stored('a1').weekday).toBe(4);
      expect(stored('a1').member_ids).toEqual([ME, PETER.id, ANTON.id]);
    });

    it('AC-8: while the member list cannot be loaded Save stays disabled, and "Try again" brings it back', async () => {
      backend.state.rosterFails = 'reject';
      await openManage();
      await fireEvent.press(await screen.findByRole('button', { name: EDIT_A, hidden: true }));
      expect(await screen.findByTestId('roster-error', { hidden: true })).toBeTruthy();
      await fireEvent.press(radio('Tuesday'));
      expect(saveDisabled()).toBe(true);
      backend.state.rosterFails = false;
      await fireEvent.press(screen.getByRole('button', { name: 'Try again', hidden: true }));
      expect(await screen.findByText(PETER.username, { hidden: true })).toBeTruthy();
      expect(saveDisabled()).toBe(false);
    });
  });
});
