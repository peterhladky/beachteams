import { act } from '@testing-library/react-native';
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { backend, ME, pickerControl, SOMEONE_ELSE, team } from '../../helpers/teamsMock';

const APP_DIR = './src/app';

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/teamsMock').backend.client,
}));
jest.mock('@react-native-community/datetimepicker', () => require('../../helpers/teamsMock').pickerModule());

const ANNA = { id: 'u-anna', username: 'Anna' };

beforeEach(() => {
  jest.useFakeTimers();
  backend.reset();
  backend.state.directory = [ANNA];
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

async function settle() {
  await act(async () => {
    jest.advanceTimersByTime(1500);
  });
}

async function chooseMember(name: string, query: string) {
  await fireEvent.changeText(screen.getByLabelText('Members', { hidden: true }), query);
  await settle();
  await fireEvent.press(screen.getByRole('button', { name, hidden: true }));
}

async function tapSave() {
  await fireEvent.press(screen.getByRole('button', { name: 'Save', hidden: true }));
}

const nameField = () => screen.getByLabelText('Player name', { hidden: true });
const contactField = () => screen.getByLabelText('Contact', { hidden: true });
const addButton = () => screen.getByRole('button', { name: /^Add$/, hidden: true });
const removeExternal = (name: string) => screen.queryByRole('button', { name: `Remove ${name}`, hidden: true });
const externalError = () => screen.queryByTestId('external-error', { hidden: true });
const createCalls = () => backend.rpc.mock.calls.filter(([n]) => n === 'create_team');
const externalArg = () => (createCalls()[0][1] as Record<string, unknown>).p_external;

type Kind = 'E-mail' | 'WhatsApp';

/** Fills the external player form (does not press "Add"). */
async function fillExternal(name: string, kind: Kind, contact: string) {
  await fireEvent.changeText(nameField(), name);
  await fireEvent.press(screen.getByRole('radio', { name: kind, hidden: true }));
  await fireEvent.changeText(contactField(), contact);
}

async function addExternal(name: string, kind: Kind, contact: string) {
  await fillExternal(name, kind, contact);
  await fireEvent.press(addButton());
}

/** The row texts of added external players (name plus the word "external"). */
const externalRow = (name: string) => screen.queryByText(new RegExp(`${name}.*external`, 'i'), { hidden: true });

async function expectRejected(name: string, kind: Kind, contact: string) {
  await fillExternal(name, kind, contact);
  await fireEvent.press(addButton());
  const error = externalError();
  expect(error).toBeTruthy();
  expect(String(error!.props.children).trim().length).toBeGreaterThan(0);
  // The error must not echo the contact (privacy). Nothing to check for an empty contact:
  // every string contains '', so not.toContain('') could never pass.
  if (contact.trim()) expect(String(error!.props.children)).not.toContain(contact.trim());
  expect(screen.queryAllByRole('button', { name: /^Remove /, hidden: true })).toHaveLength(0);
}

describe('REQ-41: Add external players by e-mail or WhatsApp when creating a team', () => {
  describe('the form', () => {
    it('AC-1: the "External players" section has a player name field, an E-mail / WhatsApp choice, a contact field, an "Add" button and the note', async () => {
      await openForm();
      expect(screen.getByText('External players', { hidden: true })).toBeTruthy();
      expect(nameField()).toBeTruthy();
      expect(screen.getByRole('radio', { name: 'E-mail', hidden: true })).toBeTruthy();
      expect(screen.getByRole('radio', { name: 'WhatsApp', hidden: true })).toBeTruthy();
      expect(contactField()).toBeTruthy();
      expect(addButton()).toBeTruthy();
      expect(screen.getByText('Only add people who agree.', { hidden: true })).toBeTruthy();
    });
  });

  describe('validation of the name', () => {
    it.each([
      ['empty', ''],
      ['only blanks', '   '],
      ['2 characters', 'Ab'],
      ['2 characters with blanks around', '  Ab '],
      ['21 characters', 'a'.repeat(21)],
    ])('AC-2: a name that is %s shows an error and nobody is added', async (_n, name) => {
      await openForm();
      await expectRejected(name, 'E-mail', 'x@example.com');
    });

    it.each([
      ['exactly 3 characters', 'Abc'],
      ['exactly 20 characters', 'a'.repeat(20)],
    ])('AC-2: a name of %s is accepted', async (_n, name) => {
      await openForm();
      await addExternal(name, 'E-mail', 'x@example.com');
      expect(externalError()).toBeNull();
      expect(removeExternal(name)).toBeTruthy();
    });

    it('AC-2: the same name as an external player already added (ignoring upper/lower case) shows an error and nobody is added', async () => {
      await openForm();
      await addExternal('Maya', 'E-mail', 'maya@example.com');
      await fillExternal('mAYA', 'WhatsApp', '+421900000000');
      await fireEvent.press(addButton());
      expect(externalError()).toBeTruthy();
      expect(screen.queryAllByRole('button', { name: /^Remove /, hidden: true })).toHaveLength(1);
    });

    it('AC-2: the same name as an app user chosen in this form (ignoring upper/lower case) shows an error and nobody is added', async () => {
      await openForm();
      await chooseMember('Anna', 'an');
      await fillExternal('ANNA', 'E-mail', 'someone@example.com');
      await fireEvent.press(addButton());
      expect(externalError()).toBeTruthy();
      expect(removeExternal('ANNA')).toBeNull();
      expect(removeExternal('Anna')).toBeTruthy(); // that one is the chosen app user, not an external player
      expect(externalRow('ANNA')).toBeNull();
    });
  });

  describe('validation of the contact', () => {
    it.each(['', 'anna', 'anna@', 'anna@example', '@example.com', 'anna @example.com'])(
      'AC-3: with "E-mail" chosen, the contact "%s" shows an error and nobody is added',
      async (contact) => {
        await openForm();
        await expectRejected('Anna Ext', 'E-mail', contact);
      },
    );

    it.each(['', '+1234567', '+1234567890123456', '421900000000', 'anna@example.com', '+42 19a0000000'])(
      'AC-3: with "WhatsApp" chosen, the contact "%s" shows an error and nobody is added',
      async (contact) => {
        await openForm();
        await expectRejected('Peter', 'WhatsApp', contact);
      },
    );

    it.each(['+12345678', '+123456789012345', '+421 900 000 000'])(
      'AC-3: with "WhatsApp" chosen, the number "%s" is accepted',
      async (contact) => {
        await openForm();
        await addExternal('Peter', 'WhatsApp', contact);
        expect(externalError()).toBeNull();
        expect(removeExternal('Peter')).toBeTruthy();
      },
    );

    it('AC-3: the same e-mail (ignoring upper/lower case) already in the list shows an error and nobody is added', async () => {
      await openForm();
      await addExternal('Maya', 'E-mail', 'Maya@Example.com');
      await fillExternal('Mayan', 'E-mail', 'maya@example.com');
      await fireEvent.press(addButton());
      expect(externalError()).toBeTruthy();
      expect(removeExternal('Mayan')).toBeNull();
      expect(removeExternal('Maya')).toBeTruthy();
    });

    it('AC-3: the same WhatsApp number already in the list shows an error and nobody is added', async () => {
      await openForm();
      await addExternal('Peter', 'WhatsApp', '+421 900 000 000');
      await fillExternal('Petra', 'WhatsApp', '+421900000000');
      await fireEvent.press(addButton());
      expect(externalError()).toBeTruthy();
      expect(removeExternal('Petra')).toBeNull();
      expect(removeExternal('Peter')).toBeTruthy();
    });

    it('AC-3: after an error the typed values are kept so they can be corrected', async () => {
      await openForm();
      await fillExternal('Anna Ext', 'E-mail', 'not-an-email');
      await fireEvent.press(addButton());
      expect(externalError()).toBeTruthy();
      expect(nameField()).toHaveDisplayValue('Anna Ext');
      expect(contactField()).toHaveDisplayValue('not-an-email');
      await fireEvent.changeText(contactField(), 'anna.ext@example.com');
      await fireEvent.press(addButton());
      expect(removeExternal('Anna Ext')).toBeTruthy();
      expect(externalError()).toBeNull();
    });
  });

  describe('adding and removing', () => {
    it('AC-4: a valid player appears in the list with the name and the word "external", and the fields are cleared', async () => {
      await openForm();
      await addExternal('Maya', 'E-mail', 'maya@example.com');
      expect(externalRow('Maya')).toBeTruthy();
      expect(removeExternal('Maya')).toBeTruthy();
      expect(nameField()).toHaveDisplayValue('');
      expect(contactField()).toHaveDisplayValue('');
    });

    it('AC-4: several players (e-mail and WhatsApp) can be added and each has its own "Remove <name>" button', async () => {
      await openForm();
      await addExternal('Maya', 'E-mail', 'maya@example.com');
      await addExternal('Peter', 'WhatsApp', '+421900000000');
      expect(externalRow('Maya')).toBeTruthy();
      expect(externalRow('Peter')).toBeTruthy();
      expect(removeExternal('Maya')).toBeTruthy();
      expect(removeExternal('Peter')).toBeTruthy();
    });

    it('AC-4: "Remove <name>" takes the player out of the list again and the player is not saved', async () => {
      await openForm();
      await addExternal('Maya', 'E-mail', 'maya@example.com');
      await addExternal('Peter', 'WhatsApp', '+421900000000');
      await fireEvent.press(removeExternal('Maya')!);
      expect(removeExternal('Maya')).toBeNull();
      expect(externalRow('Maya')).toBeNull();
      expect(removeExternal('Peter')).toBeTruthy();
      await fillValidForm();
      await tapSave();
      await screen.findByText('Slávia/3', { hidden: true });
      expect(externalArg()).toEqual([{ name: 'Peter', kind: 'whatsapp', contact: '+421900000000' }]);
    });

    it('AC-4: after removing, the same name and contact can be added again', async () => {
      await openForm();
      await addExternal('Maya', 'E-mail', 'maya@example.com');
      await fireEvent.press(removeExternal('Maya')!);
      await addExternal('Maya', 'E-mail', 'maya@example.com');
      expect(externalError()).toBeNull();
      expect(removeExternal('Maya')).toBeTruthy();
    });
  });

  describe('saving the team', () => {
    it('AC-5: Save sends the team once with exactly the added players (name, contact kind, contact value) and the form closes', async () => {
      await openForm();
      await addExternal('Maya', 'E-mail', 'maya@example.com');
      await addExternal('Peter', 'WhatsApp', '+421900000000');
      await fillValidForm();
      await tapSave();

      expect(await screen.findByText('Slávia/3', { hidden: true })).toBeTruthy();
      expect(screen.queryByLabelText('Place', { hidden: true })).toBeNull(); // form closed
      expect(createCalls()).toHaveLength(1);
      const args = createCalls()[0][1] as Record<string, unknown>;
      expect(args.p_external).toEqual([
        { name: 'Maya', kind: 'email', contact: 'maya@example.com' },
        { name: 'Peter', kind: 'whatsapp', contact: '+421900000000' },
      ]);
      expect(args.p_member_ids).toEqual([]);
      expect(args.p_place).toBe('Slávia');
      // the client still decides no owner, user or role
      expect(Object.keys(args).filter((key) => /owner|user|role|team_id/i.test(key))).toEqual([]);
    });

    it('AC-5: with no external players an empty list is sent', async () => {
      await openForm();
      await fillValidForm();
      await tapSave();
      await screen.findByText('Slávia/3', { hidden: true });
      expect(createCalls()).toHaveLength(1);
      expect(externalArg()).toEqual([]);
    });

    it('AC-5: a player typed in the fields but not added is not saved', async () => {
      await openForm();
      await fillExternal('Maya', 'E-mail', 'maya@example.com');
      await fillValidForm();
      await tapSave();
      await screen.findByText('Slávia/3', { hidden: true });
      expect(externalArg()).toEqual([]);
    });

    it('AC-5: app users and external players are sent together', async () => {
      await openForm();
      await chooseMember('Anna', 'an');
      await addExternal('Maya', 'E-mail', 'maya@example.com');
      await fillValidForm();
      await tapSave();
      await screen.findByText('Slávia/3', { hidden: true });
      const args = createCalls()[0][1] as Record<string, unknown>;
      expect(args.p_member_ids).toEqual([ANNA.id]);
      expect(args.p_external).toEqual([{ name: 'Maya', kind: 'email', contact: 'maya@example.com' }]);
    });

    it('AC-5: after saving, the team is listed with a player count that includes the external players', async () => {
      await openForm();
      await chooseMember('Anna', 'an');
      await addExternal('Maya', 'E-mail', 'maya@example.com');
      await addExternal('Peter', 'WhatsApp', '+421900000000');
      await fillValidForm();
      await tapSave();
      expect(await screen.findByText('Slávia/3', { hidden: true })).toBeTruthy();
      // me + Anna + 2 external players
      expect(screen.getByText(/\b4 players/i, { hidden: true })).toBeTruthy();
    });

    it.each<['no network' | 'server error', 'reject' | 'error']>([
      ['no network', 'reject'],
      ['server error', 'error'],
    ])('AC-5: when saving fails (%s) the form, the entered values and all external players are kept and Save retries', async (_n, failure) => {
      await openForm();
      await addExternal('Maya', 'E-mail', 'maya@example.com');
      await addExternal('Peter', 'WhatsApp', '+421900000000');
      await fillValidForm();
      backend.state.saveFails = failure;
      await tapSave();

      const message = await screen.findByTestId('save-error', { hidden: true });
      const text = String(message.props.children);
      expect(text).not.toMatch(/internal|secret|boom|XX000|Network request failed/i);
      expect(text).not.toMatch(/maya@example\.com|\+421900000000/);
      expect(screen.getByLabelText('Place', { hidden: true })).toHaveDisplayValue('Slávia');
      expect(removeExternal('Maya')).toBeTruthy();
      expect(removeExternal('Peter')).toBeTruthy();
      expect(backend.state.teams).toHaveLength(0);

      backend.state.saveFails = false;
      await tapSave();
      expect(await screen.findByText('Slávia/3', { hidden: true })).toBeTruthy();
      expect(createCalls()).toHaveLength(2);
      for (const call of createCalls()) {
        expect((call[1] as Record<string, unknown>).p_external).toEqual([
          { name: 'Maya', kind: 'email', contact: 'maya@example.com' },
          { name: 'Peter', kind: 'whatsapp', contact: '+421900000000' },
        ]);
      }
      expect(backend.state.teams).toHaveLength(1);
    });
  });

  describe('e-mail of a registered member', () => {
    it('AC-6: the registered member becomes a regular player (their username shown, not the typed name) and no external player is created', async () => {
      backend.state.registeredEmails = { 'zoe@example.com': 'user-3' };
      backend.state.usernames = { [ME]: 'me_user', 'user-3': 'zoe_real' };
      await openForm();
      await addExternal('Zed Typed', 'E-mail', 'Zoe@Example.com');
      await fillValidForm();
      await tapSave();
      await screen.findByText('Slávia/3', { hidden: true });

      expect(backend.state.teams[0].member_ids).toEqual([ME, 'user-3']);
      expect(backend.state.teams[0].externals).toEqual([]);
      expect(screen.getByText(/\b2 players/i, { hidden: true })).toBeTruthy();

      await fireEvent.press(screen.getByText('Slávia/3', { hidden: true }));
      expect(await screen.findByText(/^zoe_real\b/, { hidden: true })).toBeTruthy();
      expect(screen.queryByText(/Zed Typed/, { hidden: true })).toBeNull();
      expect(screen.queryByText(/external/i, { hidden: true })).toBeNull();
      expect(screen.queryByText(/zoe@example\.com/i, { hidden: true })).toBeNull();
    });
  });

  describe('My Teams: what the players list shows', () => {
    const MAYA = { name: 'Maya', kind: 'email' as const, value: 'maya@example.com' };
    const PETER = { name: 'Peter', kind: 'whatsapp' as const, value: '+421900000000' };

    async function openMyTeamsAndExpand(over: Partial<ReturnType<typeof team>>) {
      backend.state.usernames = { [ME]: 'me_user', [SOMEONE_ELSE]: 'olivia' };
      backend.seed(team({ id: 't1', place: 'Alpha', court: '1', externals: [MAYA, PETER], ...over }));
      await renderRouter(APP_DIR, { initialUrl: '/my-teams' });
      await fireEvent.press(await screen.findByText('Alpha/1', { hidden: true }));
      await screen.findByText(/^Maya\b/, { hidden: true });
    }

    it('AC-7: the owner sees each external player with the name, the word "external" and the e-mail or WhatsApp number entered', async () => {
      await openMyTeamsAndExpand({ owner_id: ME, member_ids: [ME] });
      expect(screen.getByText(/Maya.*external/i, { hidden: true })).toBeTruthy();
      expect(screen.getByText(/Peter.*external/i, { hidden: true })).toBeTruthy();
      expect(screen.getByText(/maya@example\.com/, { hidden: true })).toBeTruthy();
      expect(screen.getByText(/\+421900000000/, { hidden: true })).toBeTruthy();
    });

    it('AC-7: registered players are listed too, with the owner first', async () => {
      await openMyTeamsAndExpand({ owner_id: ME, member_ids: [ME, SOMEONE_ELSE] });
      expect(screen.getByText(/^me_user\b/, { hidden: true })).toBeTruthy();
      expect(screen.getByText(/^olivia\b/, { hidden: true })).toBeTruthy();
    });

    it('AC-7: the contact is read together with the external names and the team is asked for by id', async () => {
      await openMyTeamsAndExpand({ owner_id: ME, member_ids: [ME] });
      const tables = backend.from.mock.calls.map(([table]) => table);
      expect(tables).toContain('team_external_players');
      expect(tables).not.toContain('team_external_contacts'); // read only as part of the players query
    });

    it('AC-8: a member who is not the owner sees the name and the word "external" and no e-mail address or phone number anywhere', async () => {
      await openMyTeamsAndExpand({ owner_id: SOMEONE_ELSE, member_ids: [SOMEONE_ELSE, ME] });
      expect(screen.getByText(/Maya.*external/i, { hidden: true })).toBeTruthy();
      expect(screen.getByText(/Peter.*external/i, { hidden: true })).toBeTruthy();
      expect(screen.queryByText(/@/, { hidden: true })).toBeNull();
      expect(screen.queryByText(/\+\s?\d/, { hidden: true })).toBeNull();
      expect(screen.queryByText(/example\.com|421900000000/, { hidden: true })).toBeNull();
      expect(screen.queryByLabelText(/@|\+\d|example\.com/, { hidden: true })).toBeNull();
    });

    it('AC-8: "external" is text and is part of the accessible label of the row', async () => {
      await openMyTeamsAndExpand({ owner_id: SOMEONE_ELSE, member_ids: [SOMEONE_ELSE, ME] });
      expect(screen.getByLabelText(/^Maya, external/i, { hidden: true })).toBeTruthy();
    });

    it('AC-5: the player count in the list includes the external players', async () => {
      backend.seed(team({ id: 't2', place: 'Bravo', court: '2', externals: [MAYA, PETER], member_ids: [ME] }));
      await renderRouter(APP_DIR, { initialUrl: '/my-teams' });
      await screen.findByText('Bravo/2', { hidden: true });
      expect(screen.getByText(/\b3 players/i, { hidden: true })).toBeTruthy();
    });
  });
});
