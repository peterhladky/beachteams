import { act } from '@testing-library/react-native';
import { router } from 'expo-router';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { addTeamMembers } from '../../../src/services/teams';
import { backend, ME, SOMEONE_ELSE, team } from '../../helpers/teamsMock';

const APP_DIR = './src/app';

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/teamsMock').backend.client,
}));
jest.mock('@react-native-community/datetimepicker', () => require('../../helpers/teamsMock').pickerModule());

const ANNA = { id: 'u-anna', username: 'Anna' };
const ANTON = { id: 'u-anton', username: 'Anton' };
const BOB = { id: 'u-bob', username: 'Bobby' };
const MEMBER = { id: 'u-member', username: 'Annelise' }; // already in the team
const OWNER_NAME = { id: ME, username: 'Annemarie' }; // me, the owner

// Place names differ so every query matches one row only.
const mine = () => team({ id: 'a1', place: 'Slávia', court: '3', member_ids: [ME, MEMBER.id] });
const mineOther = () => team({ id: 'a2', place: 'Draždiak', court: '1', member_ids: [ME], weekday: 3 });
const notMine = () =>
  team({ id: 'p1', place: 'Patrónka', court: '2', owner_id: SOMEONE_ELSE, member_ids: [SOMEONE_ELSE, ME, 'u-x1', 'u-x2'] });

beforeEach(() => {
  jest.useFakeTimers();
  backend.reset();
  backend.state.directory = [ANNA, ANTON, BOB, MEMBER, OWNER_NAME];
  backend.seed(mine(), mineOther(), notMine());
});

afterEach(() => {
  jest.useRealTimers();
});

const ADD_SLAVIA = /Edit team.*Slávia/;
const TECHNICAL = /secret-detail|internal|TypeError|Network request failed|XX000/i;

async function openManage() {
  await renderRouter(APP_DIR, { initialUrl: '/manage-teams' });
}

async function openAdd(button: RegExp = ADD_SLAVIA) {
  await openManage();
  await fireEvent.press(await screen.findByRole('button', { name: button, hidden: true }));
  await screen.findByLabelText('Members', { hidden: true });
}

async function settle() {
  await act(async () => {
    jest.advanceTimersByTime(1500);
  });
}

const field = () => screen.getByLabelText('Members', { hidden: true });
async function search(text: string) {
  await fireEvent.changeText(field(), text);
  await settle();
}
const suggestion = (name: string) => screen.queryByRole('button', { name, hidden: true });
const removeButton = (name: string) => screen.queryByRole('button', { name: 'Remove ' + name, hidden: true });
async function choose(name: string) {
  await fireEvent.press(screen.getByRole('button', { name, hidden: true }));
}
const saveButton = () => screen.getByRole('button', { name: 'Save', hidden: true });
async function tapSave() {
  await fireEvent.press(saveButton());
  await settle();
}

const searchCalls = () => backend.rpc.mock.calls.filter(([name]) => name === 'search_team_candidates');
// REQ-47: Save sends additions through update_team_members (replaces add_team_members for the Save of this screen).
const addCalls = () => backend.rpc.mock.calls.filter(([name]) => name === 'update_team_members');
const membersOf = (id: string) => backend.state.teams.find((t) => t.id === id)?.member_ids;

describe('REQ-46: Add app users as members to an existing owned team', () => {
  it('AC-1: every owned team row on Manage Teams has an add-members button, and pressing it opens the screen for that team', async () => {
    await openManage();
    expect(await screen.findByRole('button', { name: ADD_SLAVIA, hidden: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Edit team.*Draždiak/, hidden: true })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: ADD_SLAVIA, hidden: true }));
    expect(await screen.findByLabelText('Members', { hidden: true })).toBeTruthy();
    expect(screen).toHavePathname('/add-members');
    expect(screen).toHaveSearchParams({ id: 'a1' });
  });

  it('AC-1: the search on the screen is made for the team whose button was pressed', async () => {
    await openAdd(/Edit team.*Draždiak/);
    await search('an');
    expect(searchCalls().length).toBeGreaterThanOrEqual(1);
    for (const [, args] of searchCalls()) expect((args as Record<string, unknown>).p_team).toBe('a2');
  });

  it.each([
    ['nothing', ''],
    ['1 character', 'A'],
    ['only blanks', '   '],
    ['1 character with blanks around it', '  a '],
  ])('AC-2: with %s typed no suggestions are shown and no search is sent', async (_n, text) => {
    await openAdd();
    await search(text);
    expect(searchCalls()).toHaveLength(0);
    expect(suggestion('Anna')).toBeNull();
    expect(suggestion('Anton')).toBeNull();
    expect(suggestion('Bobby')).toBeNull();
  });

  it('AC-2: typing 2 or more characters searches by the trimmed text and suggests matching usernames', async () => {
    await openAdd();
    await search('  an ');
    expect(searchCalls().length).toBeGreaterThanOrEqual(1);
    const last = searchCalls()[searchCalls().length - 1][1] as Record<string, unknown>;
    expect(String(last.p_query).trim()).toBe('an');
    expect(suggestion('Anna')).toBeTruthy();
    expect(suggestion('Anton')).toBeTruthy();
    expect(suggestion('Bobby')).toBeNull();
  });

  it('AC-2: a suggestion shows the username only, no ids, e-mail or phone', async () => {
    backend.state.directory = [{ ...ANNA, email: 'anna@example.com', phone: '+421900000000' } as typeof ANNA];
    await openAdd();
    await search('an');
    expect(suggestion('Anna')).toBeTruthy();
    expect(screen.queryByText(/@example\.com|\+421|u-anna/, { hidden: true })).toBeNull();
  });

  it('AC-2: at most 10 suggestions are shown at a time', async () => {
    backend.state.directory = Array.from({ length: 15 }, (_, i) => ({
      id: 'u-' + i,
      username: 'Player' + String(i).padStart(2, '0'),
    }));
    await openAdd();
    await search('player');
    expect(screen.getAllByRole('button', { name: /^Player\d\d$/, hidden: true })).toHaveLength(10);
  });

  it('AC-3: a person who is already a member of this team is not suggested', async () => {
    await openAdd();
    await search('anne');
    expect(suggestion('Annelise')).toBeNull();
  });

  it('AC-3: the owner (me) is not suggested', async () => {
    await openAdd();
    await search('anne');
    expect(suggestion('Annemarie')).toBeNull();
  });

  it('AC-3: someone who is a member of another team of mine only is still suggested for this team', async () => {
    backend.state.teams.find((t) => t.id === 'a2')?.member_ids.push(ANNA.id);
    await openAdd();
    await search('anna');
    expect(suggestion('Anna')).toBeTruthy();
  });

  it('AC-3: a person already chosen in this screen is not suggested again', async () => {
    await openAdd();
    await search('an');
    await choose('Anna');
    await search('an');
    expect(suggestion('Anna')).toBeNull();
    expect(suggestion('Anton')).toBeTruthy();
    const last = searchCalls()[searchCalls().length - 1][1] as Record<string, unknown>;
    expect(last.p_exclude).toEqual([ANNA.id]);
  });

  it('AC-4: tapping a suggestion puts the person in the "to be added" list and clears the search field', async () => {
    await openAdd();
    await search('an');
    await choose('Anna');
    expect(removeButton('Anna')).toBeTruthy();
    expect(field().props.value).toBe('');
    expect(suggestion('Anton')).toBeNull();
  });

  it('AC-4: removing a person from the list takes them out and they can be chosen again', async () => {
    await openAdd();
    await search('an');
    await choose('Anna');
    await fireEvent.press(removeButton('Anna')!);
    expect(removeButton('Anna')).toBeNull();
    await search('an');
    expect(suggestion('Anna')).toBeTruthy();
    await choose('Anna');
    expect(screen.getAllByRole('button', { name: 'Remove Anna', hidden: true })).toHaveLength(1);
  });

  it('AC-4: nobody appears in the list twice, even when tapped twice quickly', async () => {
    await openAdd();
    await search('an');
    const button = screen.getByRole('button', { name: 'Anna', hidden: true });
    await fireEvent.press(button);
    await fireEvent.press(button);
    expect(screen.getAllByRole('button', { name: 'Remove Anna', hidden: true })).toHaveLength(1);
    await tapSave();
    expect(addCalls()).toHaveLength(1);
    const ids = (addCalls()[0][1] as { p_add: string[] }).p_add;
    expect(ids).toEqual([ANNA.id]);
  });

  it('AC-5: saving adds exactly the chosen people, sends only the team and the chosen people, and closes the screen', async () => {
    await openAdd();
    await search('an');
    await choose('Anna');
    await search('an');
    await choose('Anton');
    await tapSave();
    expect(addCalls()).toHaveLength(1);
    const args = addCalls()[0][1] as Record<string, unknown>;
    expect(Object.keys(args).sort()).toEqual(['p_add', 'p_remove_external', 'p_remove_users', 'p_team']);
    expect(args.p_team).toBe('a1');
    expect(args.p_remove_users).toEqual([]);
    expect(args.p_remove_external).toEqual([]);
    expect([...(args.p_add as string[])].sort()).toEqual([ANNA.id, ANTON.id]);
    expect(membersOf('a1')).toEqual([ME, MEMBER.id, ANNA.id, ANTON.id]);
    expect(membersOf('a2')).toEqual([ME]);
    await waitFor(() => expect(screen).toHavePathname('/manage-teams'));
    expect(screen.queryByRole('button', { name: 'Save', hidden: true })).toBeNull();
  });

  it('AC-5: My Teams shows the increased player count for that team after saving', async () => {
    await renderRouter(APP_DIR, { initialUrl: '/my-teams' });
    expect(await screen.findByText('Slávia/3', { hidden: true })).toBeTruthy();
    expect(screen.getByText('2 players', { hidden: true })).toBeTruthy();
    await act(async () => {
      router.push('/manage-teams');
    });
    await fireEvent.press(await screen.findByRole('button', { name: ADD_SLAVIA, hidden: true }));
    await screen.findByLabelText('Members', { hidden: true });
    await search('an');
    await choose('Anna');
    await tapSave();
    await waitFor(() => expect(screen).toHavePathname('/manage-teams'));
    await act(async () => {
      router.back();
    });
    await waitFor(() => expect(screen).toHavePathname('/my-teams'));
    expect(await screen.findByText('3 players', { hidden: true })).toBeTruthy();
    expect(screen.queryByText('2 players', { hidden: true })).toBeNull();
  });

  it('AC-6: with nobody chosen the Save button is disabled and pressing it sends nothing', async () => {
    await openAdd();
    expect(saveButton().props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(saveButton());
    await settle();
    expect(addCalls()).toHaveLength(0);
    expect(screen).toHavePathname('/add-members');
  });

  it('AC-6: Save becomes enabled after choosing someone and disabled again after removing them', async () => {
    await openAdd();
    await search('an');
    await choose('Anna');
    expect(saveButton().props.accessibilityState?.disabled).toBeFalsy();
    await fireEvent.press(removeButton('Anna')!);
    expect(saveButton().props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(saveButton());
    await settle();
    expect(addCalls()).toHaveLength(0);
  });

  it('AC-7: when the search finds nobody a "No members found" message is shown', async () => {
    await openAdd();
    await search('zz');
    expect(screen.getByText('No members found', { hidden: true })).toBeTruthy();
  });

  it.each([
    ['no network', 'reject' as const],
    ['a server error', 'error' as const],
  ])(
    'AC-7: when the search fails with %s a friendly message is shown, the chosen list is kept and saving still works',
    async (_n, mode) => {
      await openAdd();
      await search('an');
      await choose('Anna');
      backend.state.searchFails = mode;
      await search('bo');
      expect(screen.getByTestId('members-search-error', { hidden: true })).toBeTruthy();
      expect(screen.queryByText(TECHNICAL, { hidden: true })).toBeNull();
      expect(removeButton('Anna')).toBeTruthy();
      await tapSave();
      expect(membersOf('a1')).toContain(ANNA.id);
    },
  );

  it.each([
    ['no network', 'reject' as const],
    ['a server error', 'error' as const],
  ])(
    'AC-8: when saving fails with %s a friendly error is shown, the list is kept and saving again retries',
    async (_n, mode) => {
      await openAdd();
      await search('an');
      await choose('Anna');
      backend.state.saveFails = mode;
      await tapSave();
      expect(screen.getByRole('alert', { hidden: true })).toBeTruthy();
      expect(screen.queryByText(TECHNICAL, { hidden: true })).toBeNull();
      expect(removeButton('Anna')).toBeTruthy();
      expect(screen).toHavePathname('/add-members');
      expect(membersOf('a1')).toEqual([ME, MEMBER.id]);

      backend.state.saveFails = false;
      await tapSave();
      expect(addCalls()).toHaveLength(2);
      expect(membersOf('a1')).toEqual([ME, MEMBER.id, ANNA.id]);
      await waitFor(() => expect(screen).toHavePathname('/manage-teams'));
    },
  );

  it('AC-9: Manage Teams offers the add-members button only for teams I own', async () => {
    await openManage();
    await screen.findByRole('button', { name: ADD_SLAVIA, hidden: true });
    expect(screen.queryByRole('button', { name: /Edit team.*Patrónka/, hidden: true })).toBeNull();
    expect(screen.getAllByRole('button', { name: /^Edit team/, hidden: true })).toHaveLength(2);
  });

  it('AC-9: an add-members request for a team I do not own is rejected and no member is added', async () => {
    const result = await addTeamMembers('p1', [ANNA.id]);
    expect(result.ok).toBe(false);
    expect(membersOf('p1')).toEqual([SOMEONE_ELSE, ME, 'u-x1', 'u-x2']);
    // The service `addTeamMembers` itself still talks to `add_team_members` (not replaced by REQ-47).
    const direct = backend.rpc.mock.calls.filter(([name]) => name === 'add_team_members');
    const args = direct[0][1] as Record<string, unknown>;
    expect(Object.keys(args).sort()).toEqual(['p_member_ids', 'p_team']);
  });
});
