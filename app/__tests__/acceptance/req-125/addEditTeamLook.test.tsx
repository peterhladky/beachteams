import { Alert, StyleSheet, type AlertButton } from 'react-native';
import { act } from '@testing-library/react-native';
import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import type { TestInstance } from 'test-renderer';

import { SOLID_VARIANT_C, VARIANT_C, fillOf } from '../../helpers/buttonLook';
import {
  BIN_ICONS,
  PLUS_ICONS,
  endsWithIcon,
  glyphsOf,
  guaranteedSize,
  hasIconNamed,
  isIconOnly,
  oldBlueIn,
  visibleWords,
} from '../../helpers/iconButton';
import { createLanguageMock } from '../../helpers/languageMock';
import { backend, ME, team } from '../../helpers/teamsMock';

const APP_DIR = './src/app';
const H = { hidden: true } as const;

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/teamsMock').backend.client,
}));
jest.mock('@react-native-community/datetimepicker', () => require('../../helpers/teamsMock').pickerModule());

const mockLanguage = createLanguageMock();
jest.mock('../../../src/services/profile', () => ({
  getMyLanguage: (userId: string) => mockLanguage.getMyLanguage(userId),
}));

const PETER = { id: 'u-peter', username: 'Peter' }; // current member of team a1
const IVANA = { id: 'ext-ivana', name: 'Ivana' }; // current external player of team a1
const ANTON = { id: 'u-anton', username: 'Anton' }; // can be added to team a1
const ANNA = { id: 'u-anna', username: 'Anna' }; // can be added on Add team

const realRpc = backend.rpc.getMockImplementation()!;
const realFrom = backend.from.getMockImplementation()!;
let alertSpy: jest.SpyInstance;

beforeEach(() => {
  jest.useFakeTimers();
  backend.reset();
  backend.rpc.mockImplementation(realRpc);
  backend.from.mockImplementation(realFrom);
  backend.state.usernames = { [ME]: 'Olga', [PETER.id]: PETER.username };
  backend.state.directory = [ANNA, ANTON];
  backend.seed(
    team({
      id: 'a1',
      place: 'Slávia',
      court: '3',
      member_ids: [ME, PETER.id],
      externals: [{ id: IVANA.id, name: IVANA.name, kind: 'whatsapp', value: '+421900123456' }],
    }),
  );
  mockLanguage.getMyLanguage.mockReset();
  mockLanguage.getMyLanguage.mockResolvedValue({ ok: true, language: 'en' });
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const styleOf = (node: TestInstance) => (StyleSheet.flatten(node.props.style) ?? {}) as Record<string, unknown>;

type Lang = 'en' | 'sk';
const TEXT = {
  en: {
    addTitle: 'Add Team',
    editTitle: 'Edit team',
    add: 'Add',
    remove: 'Remove',
    tryAgain: 'Try again',
    save: 'Save',
    members: 'Members',
    playerName: 'Player name',
    contact: 'Contact',
    marked: 'Will be removed when you press Save',
    confirm: (n: string) => `Remove ${n} from this team?`,
    loadingMembers: 'Loading the members',
    loadingTeam: 'Loading the team',
  },
  sk: {
    addTitle: 'Pridať tím',
    editTitle: 'Upraviť tím',
    add: 'Pridať',
    remove: 'Odstrániť',
    tryAgain: 'Skúsiť znova',
    save: 'Uložiť',
    members: 'Členovia',
    playerName: 'Meno hráča',
    contact: 'Kontakt',
    marked: 'Odstráni sa po stlačení Uložiť',
    confirm: (n: string) => `Odstrániť ${n} z tohto tímu?`,
    loadingMembers: 'Načítavajú sa členovia',
    loadingTeam: 'Načítava sa tím',
  },
} as const;

async function settle() {
  await act(async () => {
    jest.advanceTimersByTime(1500);
  });
}

async function openAdd(lang: Lang = 'en') {
  mockLanguage.getMyLanguage.mockResolvedValue({ ok: true, language: lang });
  await renderRouter(APP_DIR, { initialUrl: '/add-team' });
  await screen.findByRole('header', { name: TEXT[lang].addTitle, ...H });
}

/** Opens Edit team of team a1 directly (so no other screen with the old look stays mounted below it). */
async function openEdit(lang: Lang = 'en', waitFor: string | null = PETER.username) {
  mockLanguage.getMyLanguage.mockResolvedValue({ ok: true, language: lang });
  await renderRouter(APP_DIR, { initialUrl: '/edit-team?id=a1' });
  await screen.findByRole('header', { name: TEXT[lang].editTitle, ...H });
  if (waitFor) await screen.findByText(waitFor, H);
}

async function search(query: string, lang: Lang = 'en') {
  await fireEvent.changeText(screen.getByLabelText(TEXT[lang].members, H), query);
  await settle();
}

const btn = (name: string | RegExp) => screen.getByRole('button', { name, ...H });
const maybeBtn = (name: string | RegExp) => screen.queryByRole('button', { name, ...H });
const allRemoveButtons = (lang: Lang = 'en') => screen.queryAllByRole('button', { name: new RegExp(`^${TEXT[lang].remove} `), ...H });

/** Icon-only, the right icon, role button and at least 44 x 44 points. */
function expectIconButton(node: TestInstance, icons: string[]) {
  expect(isIconOnly(node)).toBe(true);
  expect(visibleWords(node)).toEqual([]);
  expect(hasIconNamed(node, icons)).toBe(true);
  const size = guaranteedSize(node);
  expect(size.width).toBeGreaterThanOrEqual(44);
  expect(size.height).toBeGreaterThanOrEqual(44);
}

/** A pending promise: the call never finishes (loading state). */
const never = () => new Promise<never>(() => undefined);

/** A query builder that never resolves (the team stays "loading"). */
function hangingBuilder() {
  const hang: unknown = new Proxy(
    {},
    {
      get: (_target, prop) => (prop === 'then' ? () => undefined : () => hang),
    },
  );
  return hang as never;
}

describe('REQ-125: + and bin icons and new-look colours on Add team and Edit team', () => {
  describe.each([['en'], ['sk']] as [Lang][])('suggested members (%s)', (lang) => {
    it(`AC-1: on Add team a suggested member row ends with a "+" icon, and the row button is still named after the member (${lang})`, async () => {
      await openAdd(lang);
      await search('Anna', lang);
      const row = btn(ANNA.username);
      expect(within(row).getByText(ANNA.username, H)).toBeTruthy();
      expect(endsWithIcon(row, PLUS_ICONS)).toBe(true);
      expect(row.props.accessibilityRole ?? row.props.role).toBe('button');
    });

    it(`AC-1: on Edit team a suggested member row ends with a "+" icon, and the row button is still named after the member (${lang})`, async () => {
      await openEdit(lang);
      await search('Anto', lang);
      const row = btn(ANTON.username);
      expect(within(row).getByText(ANTON.username, H)).toBeTruthy();
      expect(endsWithIcon(row, PLUS_ICONS)).toBe(true);
    });
  });

  describe('AC-2: tapping the row or its "+" adds the member and clears the search', () => {
    it('AC-2: on Add team, tapping the row adds the member to the chosen list and clears the search text', async () => {
      await openAdd();
      await search('Anna');
      await fireEvent.press(btn(ANNA.username));
      expect(btn('Remove Anna')).toBeTruthy();
      expect(screen.getByText('Chosen members', H)).toBeTruthy();
      expect(screen.getByLabelText('Members', H).props.value).toBe('');
      expect(maybeBtn(ANNA.username)).toBeNull();
    });

    it('AC-2: on Add team, tapping the "+" icon of the row adds the member and clears the search text', async () => {
      await openAdd();
      await search('Anna');
      const row = btn(ANNA.username);
      const [glyph] = glyphsOf(row).slice(-1);
      expect(glyph).toBeTruthy();
      await fireEvent.press(within(row).getByText(glyph, H));
      expect(btn('Remove Anna')).toBeTruthy();
      expect(screen.getByLabelText('Members', H).props.value).toBe('');
      expect(maybeBtn(ANNA.username)).toBeNull();
    });

    it('AC-2: on Edit team, tapping the row or its "+" adds the member to the chosen list and clears the search text', async () => {
      await openEdit();
      await search('Anto');
      await fireEvent.press(btn(ANTON.username));
      expect(btn('Remove Anton')).toBeTruthy();
      expect(screen.getByLabelText('Members', H).props.value).toBe('');
      expect(maybeBtn(ANTON.username)).toBeNull();
      // the "+" icon of a second suggestion
      await search('Anna');
      const row = btn(ANNA.username);
      const [glyph] = glyphsOf(row).slice(-1);
      await fireEvent.press(within(row).getByText(glyph, H));
      expect(btn('Remove Anna')).toBeTruthy();
      expect(screen.getByLabelText('Members', H).props.value).toBe('');
    });
  });

  describe.each([['en'], ['sk']] as [Lang][])('external player "+" button (%s)', (lang) => {
    it(`AC-3: the external player add button is an icon-only "+" button named "${TEXT[lang].add}", at least 44 x 44 points (${lang})`, async () => {
      await openAdd(lang);
      const add = btn(new RegExp(`^${TEXT[lang].add}$`));
      expect(add.props.accessibilityRole ?? add.props.role).toBe('button');
      expectIconButton(add, PLUS_ICONS);
    });

    it(`AC-3: a valid external player is added as before with the "+" button (${lang})`, async () => {
      await openAdd(lang);
      await fireEvent.changeText(screen.getByLabelText(TEXT[lang].playerName, H), 'Ivana');
      await fireEvent.changeText(screen.getByLabelText(TEXT[lang].contact, H), 'ivana@example.com');
      await fireEvent.press(btn(new RegExp(`^${TEXT[lang].add}$`)));
      expect(btn(`${TEXT[lang].remove} Ivana`)).toBeTruthy();
      expect(screen.getByLabelText(TEXT[lang].playerName, H).props.value).toBe('');
      expect(screen.getByLabelText(TEXT[lang].contact, H).props.value).toBe('');
    });
  });

  it('AC-3: an invalid external player is still not added and the error is shown', async () => {
    await openAdd();
    await fireEvent.changeText(screen.getByLabelText('Player name', H), 'Ivana');
    await fireEvent.changeText(screen.getByLabelText('Contact', H), 'not-an-email');
    await fireEvent.press(btn(/^Add$/));
    expect(await screen.findByTestId('external-error', H)).toBeTruthy();
    expect(allRemoveButtons()).toHaveLength(0);
  });

  describe.each([['en'], ['sk']] as [Lang][])('bin buttons on the lists of chosen entries (%s)', (lang) => {
    it(`AC-4: on Add team a chosen member and an added external player each have an icon-only bin button named "${TEXT[lang].remove} <name>" (${lang})`, async () => {
      await openAdd(lang);
      await search('Anna', lang);
      await fireEvent.press(btn(ANNA.username));
      await fireEvent.changeText(screen.getByLabelText(TEXT[lang].playerName, H), 'Ivana');
      await fireEvent.changeText(screen.getByLabelText(TEXT[lang].contact, H), 'ivana@example.com');
      await fireEvent.press(btn(new RegExp(`^${TEXT[lang].add}$`)));
      for (const name of ['Anna', 'Ivana']) {
        const bin = btn(`${TEXT[lang].remove} ${name}`);
        expect(bin.props.accessibilityRole ?? bin.props.role).toBe('button');
        expectIconButton(bin, BIN_ICONS);
      }
    });

    it(`AC-4: on Edit team a member chosen so far has an icon-only bin button named "${TEXT[lang].remove} <name>" (${lang})`, async () => {
      await openEdit(lang);
      await search('Anto', lang);
      await fireEvent.press(btn(ANTON.username));
      expectIconButton(btn(`${TEXT[lang].remove} Anton`), BIN_ICONS);
    });
  });

  it('AC-4: tapping the bin of a chosen member on Add team removes it at once, without a question', async () => {
    await openAdd();
    await search('Anna');
    await fireEvent.press(btn(ANNA.username));
    await fireEvent.press(btn('Remove Anna'));
    expect(maybeBtn('Remove Anna')).toBeNull();
    expect(screen.queryByText('Chosen members', H)).toBeNull();
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('AC-4: tapping the bin of an added external player on Add team removes it at once, without a question', async () => {
    await openAdd();
    await fireEvent.changeText(screen.getByLabelText('Player name', H), 'Ivana');
    await fireEvent.changeText(screen.getByLabelText('Contact', H), 'ivana@example.com');
    await fireEvent.press(btn(/^Add$/));
    await fireEvent.press(btn('Remove Ivana'));
    expect(maybeBtn('Remove Ivana')).toBeNull();
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('AC-4: tapping the bin of a member chosen so far on Edit team removes it at once, without a question', async () => {
    await openEdit();
    await search('Anto');
    await fireEvent.press(btn(ANTON.username));
    await fireEvent.press(btn('Remove Anton'));
    expect(maybeBtn('Remove Anton')).toBeNull();
    expect(alertSpy).not.toHaveBeenCalled();
    expect(screen.queryByText(TEXT.en.marked, H)).toBeNull();
  });

  describe('AC-5: current members on Edit team', () => {
    it('AC-5: a non-owner member and an external player each have an icon-only bin, the owner has none', async () => {
      await openEdit();
      expectIconButton(btn('Remove Peter'), BIN_ICONS);
      expectIconButton(btn('Remove Ivana'), BIN_ICONS);
      expect(maybeBtn('Remove Olga')).toBeNull();
      expect(allRemoveButtons()).toHaveLength(2);
    });

    it('AC-5: the bin asks "Remove <name> from this team?" and nothing is marked before the member is confirmed', async () => {
      await openEdit();
      await fireEvent.press(btn('Remove Peter'));
      expect(alertSpy).toHaveBeenCalledTimes(1);
      expect(alertSpy.mock.calls[0][0]).toBe('Remove Peter from this team?');
      const buttons = (alertSpy.mock.calls[0][2] ?? []) as AlertButton[];
      expect(buttons.map((b) => b.text).sort()).toEqual(['Cancel', 'Remove']);
      expect(screen.queryByText(TEXT.en.marked, H)).toBeNull();
      expect(btn('Remove Peter')).toBeTruthy();
    });

    it('AC-5: after cancelling the question the member stays a current member and nothing is marked', async () => {
      await openEdit();
      await fireEvent.press(btn('Remove Peter'));
      const buttons = (alertSpy.mock.calls[0][2] ?? []) as AlertButton[];
      await act(async () => {
        buttons.find((b) => b.text === 'Cancel')?.onPress?.();
      });
      expect(screen.queryByText(TEXT.en.marked, H)).toBeNull();
      expect(btn('Remove Peter')).toBeTruthy();
    });

    it('AC-5: only after the confirmation the name appears struck through under "Will be removed when you press Save"', async () => {
      await openEdit();
      await fireEvent.press(btn('Remove Peter'));
      const buttons = (alertSpy.mock.calls[0][2] ?? []) as AlertButton[];
      await act(async () => {
        buttons.find((b) => b.text === 'Remove')?.onPress?.();
      });
      expect(screen.getByText(TEXT.en.marked, H)).toBeTruthy();
      expect(styleOf(screen.getByText('Peter', H)).textDecorationLine).toBe('line-through');
      expect(maybeBtn('Remove Peter')).toBeNull();
    });

    it('AC-5: in Slovak the question is "Odstrániť <name> z tohto tímu?" and the marked list keeps its Slovak text', async () => {
      await openEdit('sk');
      await fireEvent.press(btn('Odstrániť Peter'));
      expect(alertSpy.mock.calls[0][0]).toBe('Odstrániť Peter z tohto tímu?');
      const buttons = (alertSpy.mock.calls[0][2] ?? []) as AlertButton[];
      await act(async () => {
        buttons.find((b) => b.text === 'Odstrániť')?.onPress?.();
      });
      expect(screen.getByText(TEXT.sk.marked, H)).toBeTruthy();
      expect(styleOf(screen.getByText('Peter', H)).textDecorationLine).toBe('line-through');
    });
  });

  describe.each([['en'], ['sk']] as [Lang][])('new-look colours (%s)', (lang) => {
    it(`AC-6: the title on Add team is centred and no element uses the old blue (${lang})`, async () => {
      await openAdd(lang);
      expect(styleOf(screen.getByRole('header', { name: TEXT[lang].addTitle, ...H })).textAlign).toBe('center');
      expect(oldBlueIn(screen.toJSON())).toEqual([]);
    });

    it(`AC-6: the title on Edit team is centred and no element uses the old blue (${lang})`, async () => {
      await openEdit(lang);
      expect(styleOf(screen.getByRole('header', { name: TEXT[lang].editTitle, ...H })).textAlign).toBe('center');
      expect(oldBlueIn(screen.toJSON())).toEqual([]);
    });

    it(`AC-6: the inputs of Add team have a new-look border colour (${lang})`, async () => {
      await openAdd(lang);
      for (const label of [TEXT[lang].members, TEXT[lang].playerName, TEXT[lang].contact]) {
        const border = String(styleOf(screen.getByLabelText(label, H)).borderColor).toLowerCase();
        expect(VARIANT_C.map((c) => c.toLowerCase())).toContain(border);
      }
    });

    it(`AC-6: the inputs of Edit team have a new-look border colour (${lang})`, async () => {
      await openEdit(lang);
      const input = screen.getByLabelText(TEXT[lang].members, H);
      const border = String(styleOf(input).borderColor).toLowerCase();
      expect(VARIANT_C.map((c) => c.toLowerCase())).toContain(border);
    });

    it(`AC-6: "Try again" when the team cannot be loaded has a solid navy fill, and nothing uses the old blue (${lang})`, async () => {
      backend.state.listFails = 'reject';
      await openEdit(lang, null);
      expect(await screen.findByTestId('edit-load-error', H)).toBeTruthy();
      const retry = btn(TEXT[lang].tryAgain);
      expect(fillOf(retry)).toBe('#3a4f8f');
      expect(oldBlueIn(screen.toJSON())).toEqual([]);
    });

    it(`AC-6: the spinner while the team is loading has a new-look colour (${lang})`, async () => {
      backend.from.mockImplementation(() => hangingBuilder());
      mockLanguage.getMyLanguage.mockResolvedValue({ ok: true, language: lang });
      await renderRouter(APP_DIR, { initialUrl: '/edit-team?id=a1' });
      const spinner = await screen.findByLabelText(TEXT[lang].loadingTeam, H);
      expect(SOLID_VARIANT_C.map((c) => c.toLowerCase())).toContain(String(spinner.props.color).toLowerCase());
      expect(oldBlueIn(screen.toJSON())).toEqual([]);
    });
  });

  describe('AC-7: Edit team while the member list is loading or failed', () => {
    it('AC-7: while loading, the spinner has a new-look colour and no bin is shown', async () => {
      backend.rpc.mockImplementation((name: string, args: Record<string, unknown>) =>
        name === 'team_roster' ? never() : realRpc(name, args),
      );
      await openEdit('en', null);
      const spinner = await screen.findByLabelText(TEXT.en.loadingMembers, H);
      expect(SOLID_VARIANT_C.map((c) => c.toLowerCase())).toContain(String(spinner.props.color).toLowerCase());
      expect(allRemoveButtons()).toHaveLength(0);
      expect(oldBlueIn(screen.toJSON())).toEqual([]);
    });

    it('AC-7: when the list fails, the error with a solid navy "Try again" is shown, no bin, and no old blue', async () => {
      backend.state.rosterFails = 'reject';
      await openEdit('en', null);
      expect(await screen.findByTestId('roster-error', H)).toBeTruthy();
      expect(fillOf(btn('Try again'))).toBe('#3a4f8f');
      expect(allRemoveButtons()).toHaveLength(0);
      expect(oldBlueIn(screen.toJSON())).toEqual([]);
    });

    it('AC-7: in Slovak the failed list shows the error with a solid navy "Skúsiť znova" and no bin', async () => {
      backend.state.rosterFails = 'reject';
      await openEdit('sk', null);
      expect(await screen.findByTestId('roster-error', H)).toBeTruthy();
      expect(fillOf(btn('Skúsiť znova'))).toBe('#3a4f8f');
      expect(allRemoveButtons('sk')).toHaveLength(0);
    });

    it('AC-7: "Try again" loads the list and then the bins appear', async () => {
      backend.state.rosterFails = 'reject';
      await openEdit('en', null);
      await screen.findByTestId('roster-error', H);
      backend.state.rosterFails = false;
      await fireEvent.press(btn('Try again'));
      expect(await screen.findByText(PETER.username, H)).toBeTruthy();
      expect(btn('Remove Peter')).toBeTruthy();
    });
  });

  describe('AC-8: Save sends the same changes as before', () => {
    const memberCalls = () => backend.rpc.mock.calls.filter(([name]) => name === 'update_team_members');

    it('AC-8: removing a member and an external player, and adding a member, sends one update with the same arguments', async () => {
      await openEdit();
      for (const name of ['Peter', 'Ivana']) {
        alertSpy.mockClear();
        await fireEvent.press(btn(`Remove ${name}`));
        const buttons = (alertSpy.mock.calls[0][2] ?? []) as AlertButton[];
        await act(async () => {
          buttons.find((b) => b.text === 'Remove')?.onPress?.();
        });
      }
      await search('Anto');
      await fireEvent.press(btn(ANTON.username));
      await fireEvent.press(btn('Save'));
      await settle();
      await waitFor(() => expect(memberCalls()).toHaveLength(1));
      expect(memberCalls()[0][1]).toEqual({
        p_team: 'a1',
        p_add: [ANTON.id],
        p_remove_users: [PETER.id],
        p_remove_external: [IVANA.id],
      });
    });

    it('AC-8: a member added and then taken out with the bin before Save is not sent', async () => {
      await openEdit();
      await search('Anto');
      await fireEvent.press(btn(ANTON.username));
      await fireEvent.press(btn('Remove Anton'));
      alertSpy.mockClear();
      await fireEvent.press(btn('Remove Peter'));
      const buttons = (alertSpy.mock.calls[0][2] ?? []) as AlertButton[];
      await act(async () => {
        buttons.find((b) => b.text === 'Remove')?.onPress?.();
      });
      await fireEvent.press(btn('Save'));
      await settle();
      await waitFor(() => expect(memberCalls()).toHaveLength(1));
      expect(memberCalls()[0][1]).toEqual({
        p_team: 'a1',
        p_add: [],
        p_remove_users: [PETER.id],
        p_remove_external: [],
      });
    });
  });
});
