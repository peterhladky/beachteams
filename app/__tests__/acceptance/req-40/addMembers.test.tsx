import { act } from '@testing-library/react-native';
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { backend, ME, pickerControl } from '../../helpers/teamsMock';

const APP_DIR = './src/app';

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/teamsMock').backend.client,
}));
jest.mock('@react-native-community/datetimepicker', () => require('../../helpers/teamsMock').pickerModule());

const ANNA = { id: 'u-anna', username: 'Anna' };
const ANTON = { id: 'u-anton', username: 'Anton' };
const BOB = { id: 'u-bob', username: 'Bobby' };

beforeEach(() => {
  jest.useFakeTimers();
  backend.reset();
  backend.state.directory = [ANNA, ANTON, BOB];
});

afterEach(() => {
  jest.useRealTimers();
});

async function openForm() {
  await renderRouter(APP_DIR, { initialUrl: '/my-teams' });
  await fireEvent.press(await screen.findByRole('button', { name: 'Add Team', hidden: true }));
  await screen.findByLabelText('Place', { hidden: true });
}

async function pick(field: RegExp, date: Date) {
  pickerControl.next = date;
  await fireEvent.press(screen.getByRole('button', { name: field, hidden: true }));
  const confirm = screen.queryByRole('button', { name: 'Confirm picker', hidden: true });
  if (confirm) await fireEvent.press(confirm);
}

async function fillValidForm() {
  await fireEvent.press(screen.getByRole('radio', { name: 'Summer', hidden: true }));
  await fireEvent.changeText(screen.getByLabelText('Place', { hidden: true }), 'Slávia');
  await fireEvent.changeText(screen.getByLabelText('Court', { hidden: true }), '3');
  await fireEvent.press(screen.getByRole('radio', { name: 'Monday', hidden: true }));
  await pick(/^Start time/, new Date(2026, 0, 15, 18, 0));
  await pick(/^End time/, new Date(2026, 0, 15, 19, 30));
  await pick(/^Season start date/, new Date(2026, 4, 1, 12, 0));
  await pick(/^Season end date/, new Date(2026, 8, 30, 12, 0));
}

/** Lets any debounce timer run and pending promises settle. */
async function settle() {
  await act(async () => {
    jest.advanceTimersByTime(1500);
  });
}

const membersField = () => screen.getByLabelText('Members', { hidden: true });

async function search(text: string) {
  await fireEvent.changeText(membersField(), text);
  await settle();
}

const suggestion = (name: string) => screen.queryByRole('button', { name, hidden: true });
const removeButton = (name: string) => screen.queryByRole('button', { name: `Remove ${name}`, hidden: true });

async function choose(name: string) {
  await fireEvent.press(screen.getByRole('button', { name, hidden: true }));
}

async function tapSave() {
  await fireEvent.press(screen.getByRole('button', { name: 'Save', hidden: true }));
}

const searchCalls = () => backend.rpc.mock.calls.filter(([name]) => name === 'search_members');
const createCalls = () => backend.rpc.mock.calls.filter(([name]) => name === 'create_team');

describe('REQ-40: Add app users as members when creating a team', () => {
  it('AC-1: the create-team form has a "Members" search field', async () => {
    await openForm();
    expect(membersField()).toBeTruthy();
  });

  it.each([
    ['nothing', ''],
    ['1 character', 'A'],
    ['only blanks', '   '],
    ['1 character with blanks around it', '  a '],
  ])('AC-1: with %s typed no suggestions are shown and no search is made', async (_name, text) => {
    await openForm();
    await search(text);
    expect(searchCalls()).toHaveLength(0);
    expect(suggestion('Anna')).toBeNull();
    expect(suggestion('Anton')).toBeNull();
    expect(suggestion('Bobby')).toBeNull();
  });

  it('AC-2: typing 2 or more characters searches by the typed text and shows usernames as suggestions', async () => {
    await openForm();
    await search('an');
    expect(searchCalls().length).toBeGreaterThanOrEqual(1);
    const last = searchCalls()[searchCalls().length - 1][1] as Record<string, unknown>;
    expect(String(last.p_query).trim()).toBe('an');
    expect(suggestion('Anna')).toBeTruthy();
    expect(suggestion('Anton')).toBeTruthy();
    expect(suggestion('Bobby')).toBeNull();
  });

  it('AC-2: a suggestion shows the username only, no ids, e-mail or phone', async () => {
    backend.state.directory = [{ ...ANNA, email: 'anna@example.com', phone: '+421900000000' } as typeof ANNA];
    await openForm();
    await search('an');
    expect(suggestion('Anna')).toBeTruthy();
    expect(screen.queryByText(/@example\.com|\+421|u-anna/, { hidden: true })).toBeNull();
  });

  it('AC-2: at most 10 suggestions are shown at a time', async () => {
    backend.state.directory = Array.from({ length: 15 }, (_, i) => ({
      id: `u-${i}`,
      username: `player${String(i).padStart(2, '0')}`,
    }));
    await openForm();
    await search('player');
    const shown = screen.queryAllByRole('button', { name: /^player\d\d$/, hidden: true });
    expect(shown).toHaveLength(10);
  });

  it('AC-2: even if the search returned more than 10 rows, only 10 are shown', async () => {
    const rows = Array.from({ length: 14 }, (_, i) => ({ id: `x-${i}`, username: `extra${String(i).padStart(2, '0')}` }));
    const original = backend.rpc.getMockImplementation();
    backend.rpc.mockImplementation(async (name, args) =>
      name === 'search_members' ? { data: rows, error: null } : original!(name, args),
    );
    await openForm();
    await search('ex');
    expect(screen.queryAllByRole('button', { name: /^extra\d\d$/, hidden: true })).toHaveLength(10);
    backend.rpc.mockImplementation(original!);
  });

  it('AC-3: people already chosen are not suggested again, and the search is told to exclude them', async () => {
    await openForm();
    await search('an');
    await choose('Anna');
    await search('an');
    expect(suggestion('Anna')).toBeNull();
    expect(suggestion('Anton')).toBeTruthy();
    const last = searchCalls()[searchCalls().length - 1][1] as Record<string, unknown>;
    expect(last.p_exclude).toEqual([ANNA.id]);
  });

  it('AC-3: a suggestion for an already chosen person is hidden even if the search returns it', async () => {
    await openForm();
    await search('an');
    await choose('Anna');
    const original = backend.rpc.getMockImplementation();
    backend.rpc.mockImplementation(async (name, args) =>
      name === 'search_members' ? { data: [ANNA, ANTON], error: null } : original!(name, args),
    );
    await search('an');
    expect(suggestion('Anna')).toBeNull();
    expect(suggestion('Anton')).toBeTruthy();
    backend.rpc.mockImplementation(original!);
  });

  it('AC-3: the owner (me) is not in the suggestions', async () => {
    backend.state.directory = [{ id: ME, username: 'MyselfOwner' }, ANNA];
    await openForm();
    await search('my');
    expect(suggestion('MyselfOwner')).toBeNull();
  });

  it('AC-4: tapping a suggestion adds the username to the chosen members and clears the search field', async () => {
    await openForm();
    await search('an');
    await choose('Anna');
    expect(removeButton('Anna')).toBeTruthy();
    expect(screen.getByText('Anna', { hidden: true })).toBeTruthy();
    expect(membersField()).toHaveDisplayValue('');
    expect(suggestion('Anton')).toBeNull(); // cleared field: no suggestions any more
  });

  it('AC-4: a chosen member can be removed again before saving', async () => {
    await openForm();
    await search('an');
    await choose('Anna');
    await fireEvent.press(removeButton('Anna')!);
    expect(removeButton('Anna')).toBeNull();
    await fillValidForm();
    await tapSave();
    await screen.findByText('Slávia/3', { hidden: true });
    expect((createCalls()[0][1] as Record<string, unknown>).p_member_ids).toEqual([]);
  });

  it('AC-4: after removing, the person can be found and chosen again', async () => {
    await openForm();
    await search('an');
    await choose('Anna');
    await fireEvent.press(removeButton('Anna')!);
    await search('an');
    expect(suggestion('Anna')).toBeTruthy();
  });

  it('AC-4: the same person can never be in the chosen list twice', async () => {
    await openForm();
    await search('an');
    const annaButton = screen.getByRole('button', { name: 'Anna', hidden: true });
    await fireEvent.press(annaButton);
    await fireEvent.press(annaButton); // a second tap on the same stale suggestion
    expect(screen.queryAllByRole('button', { name: 'Remove Anna', hidden: true })).toHaveLength(1);
    await fillValidForm();
    await tapSave();
    await screen.findByText('Slávia/3', { hidden: true });
    expect((createCalls()[0][1] as Record<string, unknown>).p_member_ids).toEqual([ANNA.id]);
  });

  it('AC-4: even when the search returns an already chosen person, choosing them again adds nothing', async () => {
    await openForm();
    await search('an');
    await choose('Anna');
    const original = backend.rpc.getMockImplementation();
    backend.rpc.mockImplementation(async (name, args) =>
      name === 'search_members' ? { data: [ANNA], error: null } : original!(name, args),
    );
    await search('an');
    const again = suggestion('Anna');
    if (again) await fireEvent.press(again);
    expect(screen.queryAllByRole('button', { name: 'Remove Anna', hidden: true })).toHaveLength(1);
    backend.rpc.mockImplementation(original!);
  });

  it('AC-5: Save sends the team once together with the ids of exactly the chosen members and the form closes', async () => {
    await openForm();
    await search('an');
    await choose('Anna');
    await search('an');
    await choose('Anton');
    await fillValidForm();
    await tapSave();

    expect(await screen.findByText('Slávia/3', { hidden: true })).toBeTruthy();
    expect(screen.queryByLabelText('Place', { hidden: true })).toBeNull(); // form closed
    expect(createCalls()).toHaveLength(1);
    const args = createCalls()[0][1] as Record<string, unknown>;
    expect([...(args.p_member_ids as string[])].sort()).toEqual([ANNA.id, ANTON.id].sort());
    expect(args.p_member_ids as string[]).not.toContain(ME);
    expect(Object.keys(args).filter((key) => /owner|user|role/i.test(key))).toEqual([]);
    expect(args.p_place).toBe('Slávia');
  });

  it('AC-5: with no chosen members an empty list is sent', async () => {
    await openForm();
    await fillValidForm();
    await tapSave();
    await screen.findByText('Slávia/3', { hidden: true });
    expect(createCalls()).toHaveLength(1);
    expect((createCalls()[0][1] as Record<string, unknown>).p_member_ids).toEqual([]);
  });

  it('AC-5: a name typed in the search field but not chosen is not saved as a member', async () => {
    await openForm();
    await search('an');
    await fillValidForm();
    await tapSave();
    await screen.findByText('Slávia/3', { hidden: true });
    expect((createCalls()[0][1] as Record<string, unknown>).p_member_ids).toEqual([]);
  });

  it('AC-6: when nobody matches a "no members found" message is shown', async () => {
    await openForm();
    await search('zzz');
    expect(await screen.findByText(/no members found/i, { hidden: true })).toBeTruthy();
  });

  it('AC-6: the "no members found" message is not shown when there are matches or before searching', async () => {
    await openForm();
    expect(screen.queryByText(/no members found/i, { hidden: true })).toBeNull();
    await search('an');
    expect(screen.queryByText(/no members found/i, { hidden: true })).toBeNull();
    await search('a');
    expect(screen.queryByText(/no members found/i, { hidden: true })).toBeNull();
  });

  it.each<['no network' | 'server error', 'reject' | 'error']>([
    ['no network', 'reject'],
    ['server error', 'error'],
  ])('AC-6: when the search fails (%s) a short friendly message is shown, nothing is lost and Save still works', async (_n, failure) => {
    await openForm();
    await search('an');
    await choose('Anna');
    await fireEvent.changeText(screen.getByLabelText('Court', { hidden: true }), '12');
    backend.state.searchFails = failure;
    await search('an');

    const message = await screen.findByTestId('members-search-error', { hidden: true });
    const text = String(message.props.children);
    expect(text.trim().length).toBeGreaterThan(0);
    expect(text).not.toMatch(/internal|secret|XX000|Network request failed|TypeError/i);
    // Chosen members and other values are kept.
    expect(removeButton('Anna')).toBeTruthy();
    expect(screen.getByLabelText('Court', { hidden: true })).toHaveDisplayValue('12');

    await fillValidForm();
    await fireEvent.changeText(screen.getByLabelText('Court', { hidden: true }), '12');
    await tapSave();
    await screen.findByText('Slávia/12', { hidden: true });
    expect(createCalls()).toHaveLength(1);
    expect((createCalls()[0][1] as Record<string, unknown>).p_member_ids).toEqual([ANNA.id]);
  });

  it('AC-7: a team saved with N chosen members is listed with N + 1 players', async () => {
    await openForm();
    await search('an');
    await choose('Anna');
    await search('an');
    await choose('Anton');
    await fillValidForm();
    await tapSave();
    expect(await screen.findByText('Slávia/3', { hidden: true })).toBeTruthy();
    expect(screen.getByText(/\b3 players/i, { hidden: true })).toBeTruthy();
  });

  it.each<['no network' | 'server error', 'reject' | 'error']>([
    ['no network', 'reject'],
    ['server error', 'error'],
  ])('AC-8: when saving fails (%s) the form stays open with all values and chosen members kept', async (_n, failure) => {
    await openForm();
    await search('an');
    await choose('Anna');
    await fillValidForm();
    backend.state.saveFails = failure;
    await tapSave();

    const message = await screen.findByTestId('save-error', { hidden: true });
    expect(String(message.props.children)).not.toMatch(/internal|secret|boom|XX000|Network request failed/i);
    expect(screen.getByLabelText('Place', { hidden: true })).toHaveDisplayValue('Slávia');
    expect(removeButton('Anna')).toBeTruthy();
    expect(backend.state.teams).toHaveLength(0);
  });

  it('AC-8: pressing Save again retries with the same chosen members', async () => {
    await openForm();
    await search('an');
    await choose('Anna');
    await fillValidForm();
    backend.state.saveFails = 'reject';
    await tapSave();
    await screen.findByTestId('save-error', { hidden: true });

    backend.state.saveFails = false;
    await tapSave();
    expect(await screen.findByText('Slávia/3', { hidden: true })).toBeTruthy();
    expect(createCalls()).toHaveLength(2);
    for (const call of createCalls()) {
      expect((call[1] as Record<string, unknown>).p_member_ids).toEqual([ANNA.id]);
    }
    expect(backend.state.teams).toHaveLength(1);
    expect(backend.state.teams[0].member_ids).toEqual([ME, ANNA.id]);
  });
});
