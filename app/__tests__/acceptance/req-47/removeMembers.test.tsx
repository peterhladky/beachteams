import { Alert, type AlertButton } from 'react-native';
import { act } from '@testing-library/react-native';
import { router } from 'expo-router';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { getTeamRoster, updateTeamMembers } from '../../../src/services/teams';
import { backend, ME, SOMEONE_ELSE, team } from '../../helpers/teamsMock';

const APP_DIR = './src/app';

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/teamsMock').backend.client,
}));
jest.mock('@react-native-community/datetimepicker', () => require('../../helpers/teamsMock').pickerModule());

const PETER = { id: 'u-peter', username: 'Peter' }; // app user in team A
const OLGA = 'Olga'; // the owner (me)
const IVANA = { id: 'ext-ivana', name: 'Ivana' }; // external player in team A
const ANTON = { id: 'u-anton', username: 'Anton' }; // can be added
const BOBBY = { id: 'u-bobby', username: 'Bobby' };

// Place names differ so every query matches one row only.
const teamA = () =>
  team({
    id: 'a1',
    place: 'Slávia',
    court: '3',
    member_ids: [ME, PETER.id],
    externals: [{ id: IVANA.id, name: IVANA.name, kind: 'whatsapp', value: '+421900123456' }],
  });
const teamB = () =>
  team({ id: 'a2', place: 'Draždiak', court: '1', season: 'winter', year: 2025, member_ids: [ME], weekday: 3 });
const teamC = () =>
  team({ id: 'p1', place: 'Patrónka', court: '2', owner_id: SOMEONE_ELSE, member_ids: [SOMEONE_ELSE, ME, 'u-x1', 'u-x2'] }); // 4 players: differs from team A's 3 and 2

let alertSpy: jest.SpyInstance;

beforeEach(() => {
  jest.useFakeTimers();
  backend.reset();
  backend.state.usernames = { [ME]: OLGA, [PETER.id]: PETER.username, 'u-x1': 'Xenia' };
  backend.state.directory = [ANTON, BOBBY];
  backend.seed(teamA(), teamB(), teamC());
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const TECHNICAL = /secret-detail|internal|TypeError|Network request failed|XX000|rpc|team_roster|update_team_members/i;
const EDIT_A = /^Edit team.*S\/26.*Slávia/;

async function openManage() {
  await renderRouter(APP_DIR, { initialUrl: '/manage-teams' });
}

async function openEdit(button: RegExp = EDIT_A) {
  await openManage();
  await fireEvent.press(await screen.findByRole('button', { name: button, hidden: true }));
  await screen.findByRole('header', { name: 'Edit team', hidden: true });
}

/** Opens Edit team for team A and waits until the member list is shown. */
async function openLoaded() {
  await openEdit();
  await screen.findByText(PETER.username, { hidden: true });
}

async function settle() {
  await act(async () => {
    jest.advanceTimersByTime(1500);
  });
}

const removeBtn = (name: string) => screen.queryByRole('button', { name: 'Remove ' + name, hidden: true });
const allRemoveBtns = () => screen.queryAllByRole('button', { name: /^Remove /, hidden: true });
const saveButton = () => screen.getByRole('button', { name: 'Save', hidden: true });
const saveDisabled = () => saveButton().props.accessibilityState?.disabled === true;
async function tapSave() {
  await fireEvent.press(saveButton());
  await settle();
}
const field = () => screen.getByLabelText('Members', { hidden: true });
async function chooseToAdd(query: string, name: string) {
  await fireEvent.changeText(field(), query);
  await settle();
  await fireEvent.press(await screen.findByRole('button', { name, hidden: true }));
}

const updateCalls = () => backend.rpc.mock.calls.filter(([name]) => name === 'update_team_members');
const rosterCalls = () => backend.rpc.mock.calls.filter(([name]) => name === 'team_roster');
const membersOf = (id: string) => backend.state.teams.find((t) => t.id === id)?.member_ids;
const externalsOf = (id: string) => backend.state.teams.find((t) => t.id === id)?.externals?.map((e) => e.id);

/** Presses "Remove <name>", checks the confirmation and returns its buttons. */
async function askToRemove(name: string) {
  alertSpy.mockClear();
  await fireEvent.press(removeBtn(name)!);
  expect(alertSpy).toHaveBeenCalledTimes(1);
  const [title, , buttons] = alertSpy.mock.calls[0];
  return { title: title as string, buttons: (buttons ?? []) as AlertButton[] };
}
async function press(button: AlertButton | undefined) {
  await act(async () => {
    button?.onPress?.();
  });
}
async function confirmRemove(name: string) {
  const { buttons } = await askToRemove(name);
  await press(buttons.find((b) => b.text === 'Remove'));
}

describe('REQ-47: Remove members from a team via Edit team screen', () => {
  it('AC-1: each owned team row has an "Edit team" button whose name includes season and place, and no row has "Add members"', async () => {
    await openManage();
    expect(await screen.findByRole('button', { name: EDIT_A, hidden: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Edit team.*W\/25.*Draždiak/, hidden: true })).toBeTruthy();
    expect(screen.queryAllByRole('button', { name: /Add members/, hidden: true })).toHaveLength(0);
    expect(screen.queryByText(/Add members/, { hidden: true })).toBeNull();
  });

  it('AC-1: the team owned by someone else is not shown', async () => {
    await openManage();
    await screen.findByRole('button', { name: EDIT_A, hidden: true });
    expect(screen.queryByRole('button', { name: /Patrónka/, hidden: true })).toBeNull();
    expect(screen.getAllByRole('button', { name: /^Edit team/, hidden: true })).toHaveLength(2);
  });

  it('AC-1: pressing "Edit team" of A opens the screen titled "Edit team" for team A', async () => {
    await openEdit();
    expect(screen.getByRole('header', { name: 'Edit team', hidden: true })).toBeTruthy();
    expect(screen).toHavePathname('/add-members');
    expect(screen).toHaveSearchParams({ id: 'a1' });
    await waitFor(() => expect(rosterCalls().length).toBeGreaterThanOrEqual(1));
    for (const [, args] of rosterCalls()) expect((args as Record<string, unknown>).p_team).toBe('a1');
  });

  it('AC-2: the screen lists the owner, the app user and the external player by name', async () => {
    await openLoaded();
    expect(screen.getByText(OLGA, { hidden: true })).toBeTruthy();
    expect(screen.getByText(PETER.username, { hidden: true })).toBeTruthy();
    expect(screen.getByText(IVANA.name, { hidden: true })).toBeTruthy();
  });

  it('AC-2: the app user and the external player each have a "Remove" button, the owner has none', async () => {
    await openLoaded();
    expect(removeBtn(PETER.username)).toBeTruthy();
    expect(removeBtn(IVANA.name)).toBeTruthy();
    expect(removeBtn(OLGA)).toBeNull();
    expect(allRemoveBtns()).toHaveLength(2);
  });

  it('AC-2: the list shows no contact details of the external player', async () => {
    await openLoaded();
    expect(screen.queryByText(/\+421|900123456/, { hidden: true })).toBeNull();
  });

  it('AC-2: choosing people to add still works on this screen', async () => {
    await openLoaded();
    await chooseToAdd('an', 'Anton');
    expect(removeBtn('Anton')).toBeTruthy();
    expect(saveDisabled()).toBe(false);
  });

  it('AC-3: pressing "Remove" asks "Remove <name> from this team?" with the buttons "Remove" and "Cancel"', async () => {
    await openLoaded();
    const { title, buttons } = await askToRemove(PETER.username);
    expect(title).toBe('Remove Peter from this team?');
    expect(buttons.map((b) => b.text).sort()).toEqual(['Cancel', 'Remove']);
  });

  it('AC-3: the confirmation for an external player names that player', async () => {
    await openLoaded();
    const { title } = await askToRemove(IVANA.name);
    expect(title).toBe('Remove Ivana from this team?');
  });

  it('AC-3: pressing "Cancel" changes nothing: the member stays in the list and Save stays disabled', async () => {
    await openLoaded();
    const { buttons } = await askToRemove(PETER.username);
    await press(buttons.find((b) => b.text === 'Cancel'));
    expect(removeBtn(PETER.username)).toBeTruthy();
    expect(screen.getByText(PETER.username, { hidden: true })).toBeTruthy();
    expect(saveDisabled()).toBe(true);
    expect(updateCalls()).toHaveLength(0);
  });

  it('AC-3: "Cancel" keeps Save as it was, also when someone was already chosen to be added', async () => {
    await openLoaded();
    await chooseToAdd('an', 'Anton');
    const { buttons } = await askToRemove(PETER.username);
    await press(buttons.find((b) => b.text === 'Cancel'));
    expect(removeBtn(PETER.username)).toBeTruthy();
    expect(saveDisabled()).toBe(false);
  });

  it('AC-4: confirming marks the member for removal: no Remove button and no longer a current member', async () => {
    await openLoaded();
    await confirmRemove(PETER.username);
    expect(removeBtn(PETER.username)).toBeNull();
    expect(removeBtn(IVANA.name)).toBeTruthy();
    expect(screen.getByText(OLGA, { hidden: true })).toBeTruthy();
  });

  it('AC-4: confirming sends no request to the server yet, and Save becomes enabled', async () => {
    await openLoaded();
    expect(saveDisabled()).toBe(true);
    await confirmRemove(PETER.username);
    expect(updateCalls()).toHaveLength(0);
    expect(saveDisabled()).toBe(false);
    expect(membersOf('a1')).toEqual([ME, PETER.id]);
  });

  it('AC-4: leaving the screen without Save removes nobody, and the member is listed again when reopened', async () => {
    await openLoaded();
    await confirmRemove(PETER.username);
    await confirmRemove(IVANA.name);
    await act(async () => {
      router.back();
    });
    await waitFor(() => expect(screen).toHavePathname('/manage-teams'));
    expect(updateCalls()).toHaveLength(0);
    expect(membersOf('a1')).toEqual([ME, PETER.id]);
    expect(externalsOf('a1')).toEqual([IVANA.id]);
    await fireEvent.press(await screen.findByRole('button', { name: EDIT_A, hidden: true }));
    await screen.findByText(PETER.username, { hidden: true });
    expect(removeBtn(PETER.username)).toBeTruthy();
    expect(removeBtn(IVANA.name)).toBeTruthy();
  });

  it('AC-4: Save is disabled when nobody is chosen to be added and nobody is marked, and pressing it sends nothing', async () => {
    await openLoaded();
    expect(saveDisabled()).toBe(true);
    await fireEvent.press(saveButton());
    await settle();
    expect(updateCalls()).toHaveLength(0);
    expect(screen).toHavePathname('/add-members');
  });

  it('AC-4: Save stays enabled when a chosen addition is taken back but a member is marked', async () => {
    await openLoaded();
    await confirmRemove(PETER.username);
    await chooseToAdd('an', 'Anton');
    await fireEvent.press(removeBtn('Anton')!);
    expect(saveDisabled()).toBe(false);
  });

  it('AC-5: Save sends the team, the members to remove (by id) and the additions in one request, and closes the screen', async () => {
    await openLoaded();
    await confirmRemove(PETER.username);
    await confirmRemove(IVANA.name);
    await chooseToAdd('an', 'Anton');
    await tapSave();
    expect(updateCalls()).toHaveLength(1);
    const args = updateCalls()[0][1] as Record<string, unknown>;
    expect(Object.keys(args).sort()).toEqual(['p_add', 'p_remove_external', 'p_remove_users', 'p_team']);
    expect(args.p_team).toBe('a1');
    expect(args.p_add).toEqual([ANTON.id]);
    expect(args.p_remove_users).toEqual([PETER.id]);
    expect(args.p_remove_external).toEqual([IVANA.id]);
    await waitFor(() => expect(screen).toHavePathname('/manage-teams'));
    expect(screen.queryByRole('button', { name: 'Save', hidden: true })).toBeNull();
  });

  it('AC-5: removing only one app user sends only that id; the other team and the owner are untouched', async () => {
    await openLoaded();
    await confirmRemove(PETER.username);
    await tapSave();
    expect(updateCalls()).toHaveLength(1);
    const args = updateCalls()[0][1] as Record<string, unknown>;
    expect(args.p_add).toEqual([]);
    expect(args.p_remove_users).toEqual([PETER.id]);
    expect(args.p_remove_external).toEqual([]);
    expect(membersOf('a1')).toEqual([ME]);
    expect(externalsOf('a1')).toEqual([IVANA.id]);
    expect(membersOf('a2')).toEqual([ME]);
    await waitFor(() => expect(screen).toHavePathname('/manage-teams'));
  });

  it('AC-5: removing only an external player sends only that id', async () => {
    await openLoaded();
    await confirmRemove(IVANA.name);
    await tapSave();
    const args = updateCalls()[0][1] as Record<string, unknown>;
    expect(args.p_remove_users).toEqual([]);
    expect(args.p_remove_external).toEqual([IVANA.id]);
    expect(externalsOf('a1')).toEqual([]);
    expect(membersOf('a1')).toEqual([ME, PETER.id]);
  });

  it('AC-5: My Teams shows the reduced player count for that team after saving', async () => {
    await renderRouter(APP_DIR, { initialUrl: '/my-teams' });
    expect(await screen.findByText('Slávia/3', { hidden: true })).toBeTruthy();
    expect(screen.getByText('3 players', { hidden: true })).toBeTruthy();
    await act(async () => {
      router.push('/manage-teams');
    });
    await fireEvent.press(await screen.findByRole('button', { name: EDIT_A, hidden: true }));
    await screen.findByText(PETER.username, { hidden: true });
    await confirmRemove(PETER.username);
    await confirmRemove(IVANA.name);
    await chooseToAdd('an', 'Anton');
    await tapSave();
    await waitFor(() => expect(screen).toHavePathname('/manage-teams'));
    await act(async () => {
      router.back();
    });
    await waitFor(() => expect(screen).toHavePathname('/my-teams'));
    expect(await screen.findByText('2 players', { hidden: true })).toBeTruthy();
    expect(screen.queryByText('3 players', { hidden: true })).toBeNull();
  });

  it('AC-5: a removed app user no longer belongs to the team on the server', async () => {
    await openLoaded();
    await confirmRemove(PETER.username);
    await tapSave();
    expect(membersOf('a1')).not.toContain(PETER.id);
  });

  it.each([
    ['no network', 'reject' as const],
    ['a server error', 'error' as const],
  ])(
    'AC-6: when Save fails with %s a friendly error is shown, the screen stays open, marks and additions are kept, nobody is removed',
    async (_n, mode) => {
      await openLoaded();
      await confirmRemove(PETER.username);
      await chooseToAdd('an', 'Anton');
      backend.state.saveFails = mode;
      await tapSave();
      expect(screen.getByRole('alert', { hidden: true })).toBeTruthy();
      expect(screen.queryByText(TECHNICAL, { hidden: true })).toBeNull();
      expect(screen).toHavePathname('/add-members');
      expect(removeBtn(PETER.username)).toBeNull(); // still marked
      expect(removeBtn('Anton')).toBeTruthy(); // still chosen
      expect(membersOf('a1')).toEqual([ME, PETER.id]);
      expect(externalsOf('a1')).toEqual([IVANA.id]);
    },
  );

  it('AC-6: pressing Save again retries and then removes the marked members', async () => {
    await openLoaded();
    await confirmRemove(PETER.username);
    await chooseToAdd('an', 'Anton');
    backend.state.saveFails = 'reject';
    await tapSave();
    backend.state.saveFails = false;
    await tapSave();
    expect(updateCalls()).toHaveLength(2);
    expect(membersOf('a1')).toEqual([ME, ANTON.id]);
    await waitFor(() => expect(screen).toHavePathname('/manage-teams'));
  });

  it.each([
    ['no network', 'reject' as const],
    ['a server error', 'error' as const],
  ])('AC-7: when the member list cannot be loaded (%s) a friendly error with "Try again" is shown', async (_n, mode) => {
    backend.state.rosterFails = mode;
    await openEdit();
    expect(await screen.findByTestId('roster-error', { hidden: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again', hidden: true })).toBeTruthy();
    expect(screen.queryByText(TECHNICAL, { hidden: true })).toBeNull();
    expect(allRemoveBtns()).toHaveLength(0);
    expect(screen.queryByText(PETER.username, { hidden: true })).toBeNull();
  });

  it('AC-7: "Try again" loads the list', async () => {
    backend.state.rosterFails = 'reject';
    await openEdit();
    await screen.findByTestId('roster-error', { hidden: true });
    backend.state.rosterFails = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Try again', hidden: true }));
    expect(await screen.findByText(PETER.username, { hidden: true })).toBeTruthy();
    expect(screen.queryByTestId('roster-error', { hidden: true })).toBeNull();
    expect(removeBtn(PETER.username)).toBeTruthy();
    expect(removeBtn(IVANA.name)).toBeTruthy();
  });

  it('AC-8: removing a member of a team I do not own is rejected and nobody is removed', async () => {
    const result = await updateTeamMembers('p1', { add: [], removeUsers: ['u-x1'], removeExternal: [] });
    expect(result.ok).toBe(false);
    expect(membersOf('p1')).toEqual([SOMEONE_ELSE, ME, 'u-x1', 'u-x2']);
    const args = updateCalls()[0][1] as Record<string, unknown>;
    expect(args).toEqual({ p_team: 'p1', p_add: [], p_remove_users: ['u-x1'], p_remove_external: [] });
  });

  it('AC-8: a request to remove the owner of a team is rejected and nobody is removed', async () => {
    const result = await updateTeamMembers('a1', { add: [], removeUsers: [ME], removeExternal: [] });
    expect(result.ok).toBe(false);
    expect(membersOf('a1')).toEqual([ME, PETER.id]);
  });

  it('AC-8: a team I own can be changed through the service, and the roster of a team I do not own is refused', async () => {
    const ok = await updateTeamMembers('a1', { add: [ANTON.id], removeUsers: [PETER.id], removeExternal: [IVANA.id] });
    expect(ok.ok).toBe(true);
    expect(membersOf('a1')).toEqual([ME, ANTON.id]);
    expect(externalsOf('a1')).toEqual([]);
    const foreign = await getTeamRoster('p1');
    expect(foreign.ok).toBe(false);
  });

  it('AC-2: getTeamRoster returns ids, kind, name and owner flag, owner first, from team_roster', async () => {
    const result = await getTeamRoster('a1');
    expect(rosterCalls()[0][1]).toEqual({ p_team: 'a1' });
    expect(result).toEqual({
      ok: true,
      roster: [
        { id: ME, kind: 'user', name: OLGA, isOwner: true },
        { id: IVANA.id, kind: 'external', name: IVANA.name, isOwner: false },
        { id: PETER.id, kind: 'user', name: PETER.username, isOwner: false },
      ],
    });
  });

  it('AC-7: getTeamRoster reports a failure instead of throwing', async () => {
    backend.state.rosterFails = 'reject';
    expect(await getTeamRoster('a1')).toEqual({ ok: false });
    backend.state.rosterFails = 'error';
    expect(await getTeamRoster('a1')).toEqual({ ok: false });
  });
});
