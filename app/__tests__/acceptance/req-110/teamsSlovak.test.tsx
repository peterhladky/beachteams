import { Alert, type AlertButton } from 'react-native';
import { act, within } from '@testing-library/react-native';
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { createLanguageMock } from '../../helpers/languageMock';
import { backend, ME, pickerControl, SOMEONE_ELSE, team } from '../../helpers/teamsMock';

// Real route tree rendered by Expo Router's test renderer. Supabase (teams backend fake) and the language
// read of the profile service are mocked at the module boundary: no network.
const APP_DIR = './src/app';

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/teamsMock').backend.client,
}));
jest.mock('@react-native-community/datetimepicker', () => require('../../helpers/teamsMock').pickerModule());

const mockLanguage = createLanguageMock();
jest.mock('../../../src/services/profile', () => ({
  getMyLanguage: (userId: string) => mockLanguage.getMyLanguage(userId),
}));

const H = { hidden: true } as const;
const realRpc = backend.rpc.getMockImplementation()!;

const PETER = { id: 'u-peter', username: 'Peter' };
const SUNDAY = { id: 'u-sunday', username: 'Sunday' }; // a member whose name looks like a day: never translated
const ANTON = { id: 'u-anton', username: 'Anton' };
const IVANA = { id: 'ext-ivana', name: 'Ivana' };

const LOAD_ERROR = 'Tvoje tímy sa nepodarilo načítať. Skontroluj pripojenie a skús to znova.';

/** A query that never finishes: the screen stays in its loading state. */
function neverEnding() {
  const never: Record<string, unknown> = {};
  for (const name of ['select', 'eq', 'order', 'limit', 'single', 'maybeSingle']) never[name] = () => never;
  never.then = () => undefined;
  return never as never;
}

/** The next call of the rpc function `name` never finishes; everything else works as usual. */
function hangRpc(name: string) {
  backend.rpc.mockImplementation((rpcName: string, args: Record<string, unknown>) =>
    rpcName === name ? new Promise(() => undefined) : realRpc(rpcName, args),
  );
}

// Weekday 1..7 on seven active teams I own; place names look like English day/season words on purpose.
const weekTeams = () =>
  [1, 2, 3, 4, 5, 6, 7].map((weekday) =>
    team({
      id: `w${weekday}`,
      place: `Place${weekday}`,
      court: String(weekday),
      weekday,
      start_time: `${String(8 + weekday).padStart(2, '0')}:00:00`,
      end_time: `${String(8 + weekday).padStart(2, '0')}:45:00`,
    }),
  );

const activeTeam = () =>
  team({
    id: 'a1',
    place: 'Winter Hall', // English season words in a place stay as typed
    court: 'A',
    season: 'summer',
    year: 2026,
    weekday: 1,
    start_time: '18:00:00',
    end_time: '19:30:00',
    season_start: '2026-05-01',
    season_end: '2026-09-30',
    total_charge: 40,
    charge_per_person: 8,
    member_ids: [ME, PETER.id, SUNDAY.id],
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
    member_ids: [ME, PETER.id],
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
    member_ids: [SOMEONE_ELSE, ME],
  });

let alertSpy: jest.SpyInstance;

function saveMemberLanguage(language: string) {
  mockLanguage.getMyLanguage.mockResolvedValue({ ok: true, language });
}

beforeEach(() => {
  jest.useFakeTimers();
  backend.reset();
  backend.rpc.mockImplementation(realRpc);
  backend.state.usernames = { [ME]: 'Olga', [PETER.id]: PETER.username, [SUNDAY.id]: SUNDAY.username };
  backend.state.directory = [ANTON];
  mockLanguage.getMyLanguage.mockReset();
  saveMemberLanguage('sk');
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function settle() {
  await act(async () => {
    jest.advanceTimersByTime(1500);
  });
}

const open = (url: string) => renderRouter(APP_DIR, { initialUrl: url });
const header = (name: string) => screen.findByRole('header', { name, ...H });
const button = (name: string | RegExp) => screen.getByRole('button', { name, ...H });
const queryButton = (name: string | RegExp) => screen.queryByRole('button', { name, ...H });
const radio = (name: string) => screen.getByRole('radio', { name, ...H });
const text = (value: string | RegExp) => screen.getByText(value, H);
const queryText = (value: string | RegExp) => screen.queryByText(value, H);
const rowOf = (id: string) => screen.getByTestId(`team-row-${id}`, H);

const timeOf = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(2026, 0, 15, h, m);
};
const dateOf = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0);
};
async function pick(field: string | RegExp, date: Date) {
  pickerControl.next = date;
  await fireEvent.press(button(field));
  const confirm = screen.queryByRole('button', { name: 'Confirm picker', ...H });
  if (confirm) await fireEvent.press(confirm);
}

describe('REQ-110: Show Teams screens in English or Slovak per saved language', () => {
  describe('AC-1: My Teams in Slovak', () => {
    it('AC-1: the heading, the buttons and the inactive-teams switch label are Slovak', async () => {
      backend.seed(activeTeam());
      await open('/my-teams');
      expect(await header('Moje tímy')).toBeTruthy();
      expect(button('Pridať tím')).toBeTruthy();
      expect(button('Spravovať tímy')).toBeTruthy();
      expect(text('Zobraziť neaktívne tímy')).toBeTruthy();
      expect(screen.getByRole('switch', { name: 'Zobraziť neaktívne tímy', ...H })).toBeTruthy();
      expect(queryButton('Add Team')).toBeNull();
      expect(queryButton('Manage Teams')).toBeNull();
      expect(queryText('Show inactive teams')).toBeNull();
    });

    it('AC-1: the empty text is Slovak', async () => {
      await open('/my-teams');
      expect(await screen.findByTestId('teams-empty', H)).toHaveTextContent('Zoznam je prázdny.');
    });

    it('AC-1: the load-error text and "Try again" are Slovak', async () => {
      backend.state.listFails = 'error';
      await open('/my-teams');
      expect(await screen.findByTestId('teams-error', H)).toHaveTextContent(LOAD_ERROR);
      expect(button('Skúsiť znova')).toBeTruthy();
      expect(queryButton('Try again')).toBeNull();
    });

    it('AC-1 + AC-7: the loading indicator is labelled in Slovak', async () => {
      backend.from.mockImplementationOnce(() => neverEnding());
      await open('/my-teams');
      expect(await screen.findByLabelText('Načítavajú sa tvoje tímy', H)).toBeTruthy();
      expect(screen.queryByLabelText('Loading your teams', H)).toBeNull();
    });

    it('AC-1: the "Inactive" label of an inactive team is "Neaktívny" once the switch is on', async () => {
      backend.seed(activeTeam(), inactiveTeam());
      await open('/my-teams');
      await screen.findByTestId('team-row-a1', H);
      expect(queryText('Neaktívny')).toBeNull();
      await fireEvent(screen.getByRole('switch', { name: 'Zobraziť neaktívne tímy', ...H }), 'valueChange', true);
      await screen.findByTestId('team-row-i1', H);
      // REQ-120 replaced this: no marker text on My Teams rows; the row's accessibility label says it instead.
      expect(within(rowOf('i1')).queryByText('Neaktívny', H)).toBeNull();
      expect(String(within(rowOf('i1')).getByRole('button', H).props.accessibilityLabel ?? '')).toMatch(/neaktívn/i);
      expect(queryText('Inactive')).toBeNull();
    });

    it('AC-1 + AC-6: the owner and external labels in the player list are Slovak, names stay as stored', async () => {
      backend.seed(activeTeam());
      await open('/my-teams');
      await fireEvent.press(await screen.findByTestId('team-row-a1', H).then((row) => within(row).getByRole('button', H)));
      expect(await screen.findByText('Olga (vlastník)', H)).toBeTruthy();
      expect(text('Ivana (externý)')).toBeTruthy();
      expect(text('Peter')).toBeTruthy();
      expect(text('Sunday')).toBeTruthy();
      expect(queryText(/\(owner\)|\(external\)/)).toBeNull();
      // Accessibility labels of the player lines (AC-7).
      expect(screen.getByLabelText('Olga, vlastník', H)).toBeTruthy();
      expect(screen.getByLabelText(/^Ivana, externý/, H)).toBeTruthy();
    });

    it('AC-1 + AC-7: the player-list loading label and its error text and button are Slovak', async () => {
      backend.seed(activeTeam());
      backend.state.playersFails = 'error';
      await open('/my-teams');
      const toggle = within(await screen.findByTestId('team-row-a1', H)).getByRole('button', H);
      await fireEvent.press(toggle);
      expect(await screen.findByText('Hráčov sa nepodarilo načítať. Skús to znova.', H)).toBeTruthy();
      expect(button('Skúsiť znova')).toBeTruthy();

      // A second member opens a team whose list never arrives: the spinner label is Slovak.
      backend.state.playersFails = false;
      hangRpc('team_players');
      await fireEvent.press(button('Skúsiť znova'));
      expect(await screen.findByLabelText('Načítavajú sa hráči', H)).toBeTruthy();
    });
  });

  describe('AC-2: Add Team in Slovak', () => {
    beforeEach(async () => {
      await open('/add-team');
      await header('Pridať tím');
    });

    it('AC-2: the title, the section labels and the Save button are Slovak', () => {
      for (const label of ['Sezóna', 'Rok', 'Miesto', 'Kurt', 'Deň v týždni']) expect(text(label)).toBeTruthy();
      expect(screen.getByLabelText('Rok', H)).toBeTruthy();
      expect(screen.getByLabelText('Miesto', H)).toBeTruthy();
      expect(screen.getByLabelText('Kurt', H)).toBeTruthy();
      expect(button('Uložiť')).toBeTruthy();
      expect(queryButton('Save')).toBeNull();
      expect(queryText('Season')).toBeNull();
    });

    it('AC-2 + AC-6: the season choices are Zima / Leto and the day choices are the full Slovak day names', () => {
      expect(radio('Zima')).toBeTruthy();
      expect(radio('Leto')).toBeTruthy();
      for (const day of ['pondelok', 'utorok', 'streda', 'štvrtok', 'piatok', 'sobota', 'nedeľa']) {
        expect(radio(day)).toBeTruthy();
      }
      expect(screen.queryByRole('radio', { name: 'Winter', ...H })).toBeNull();
      expect(screen.queryByRole('radio', { name: 'Monday', ...H })).toBeNull();
    });

    it('AC-2 + AC-7: the time and date fields, their "not set" value and the charge fields are Slovak', () => {
      for (const label of ['Začiatok', 'Koniec', 'Začiatok sezóny', 'Koniec sezóny']) {
        expect(button(`${label}, nezadané`)).toBeTruthy();
      }
      expect(screen.getByLabelText('Celková cena kurtu (EUR, nepovinné)', H)).toBeTruthy();
      expect(screen.getByLabelText('Cena na osobu (EUR, nepovinné)', H)).toBeTruthy();
      expect(queryButton(/not set/)).toBeNull();
    });

    it('AC-2: the picker closes with the Slovak "Hotovo" button', async () => {
      await fireEvent.press(button('Začiatok, nezadané'));
      expect(button('Hotovo')).toBeTruthy();
      expect(queryButton('Done')).toBeNull();
    });

    it('AC-2: the member search part is Slovak', async () => {
      expect(text('Členovia')).toBeTruthy();
      expect(screen.getByPlaceholderText('Hľadať podľa používateľského mena', H)).toBeTruthy();
      expect(screen.getByLabelText('Členovia', H)).toBeTruthy();

      await fireEvent.changeText(screen.getByLabelText('Členovia', H), 'zzzz');
      await settle();
      expect(await screen.findByText('Nenašli sa žiadni členovia', H)).toBeTruthy();

      await fireEvent.changeText(screen.getByLabelText('Členovia', H), 'Ant');
      await settle();
      await fireEvent.press(await screen.findByRole('button', { name: 'Anton', ...H }));
      expect(text('Vybraní členovia')).toBeTruthy();
      // The member's name stays as stored, the button is Slovak.
      expect(button('Odstrániť Anton')).toBeTruthy();
      expect(queryButton('Remove Anton')).toBeNull();
    });

    it('AC-2: the member search error is Slovak', async () => {
      backend.state.searchFails = 'error';
      await fireEvent.changeText(screen.getByLabelText('Členovia', H), 'Ant');
      await settle();
      expect(await screen.findByTestId('members-search-error', H)).toHaveTextContent(
        'Teraz sa nedá hľadať. Tím môžeš aj tak uložiť.',
      );
    });

    it('AC-2: the external players part is Slovak', async () => {
      expect(text('Externí hráči')).toBeTruthy();
      expect(text('Pridávaj len ľudí, ktorí s tým súhlasia.')).toBeTruthy();
      expect(screen.getByLabelText('Meno hráča', H)).toBeTruthy();
      expect(screen.getByLabelText('Kontakt', H)).toBeTruthy();
      expect(radio('E-mail')).toBeTruthy();
      expect(radio('WhatsApp')).toBeTruthy();
      expect(button('Pridať')).toBeTruthy();

      await fireEvent.changeText(screen.getByLabelText('Meno hráča', H), 'Ivana');
      await fireEvent.changeText(screen.getByLabelText('Kontakt', H), 'ivana@example.com');
      await fireEvent.press(button('Pridať'));
      expect(text('Ivana (externý)')).toBeTruthy();
      expect(button('Odstrániť Ivana')).toBeTruthy();
      expect(queryText(/\(external\)/)).toBeNull();
    });

    it('AC-2: "Saving..." is shown in Slovak while the team is being saved', async () => {
      await fireEvent.press(radio('Leto'));
      await fireEvent.changeText(screen.getByLabelText('Rok', H), '2026');
      await fireEvent.changeText(screen.getByLabelText('Miesto', H), 'Slávia');
      await fireEvent.changeText(screen.getByLabelText('Kurt', H), '3');
      await fireEvent.press(radio('pondelok'));
      await pick('Začiatok, nezadané', timeOf('18:00'));
      await pick('Koniec, nezadané', timeOf('19:30'));
      await pick('Začiatok sezóny, nezadané', dateOf('2026-05-01'));
      await pick('Koniec sezóny, nezadané', dateOf('2026-09-30'));

      hangRpc('create_team');
      await fireEvent.press(button('Uložiť'));
      expect(await screen.findByText('Ukladá sa...', H)).toBeTruthy();

      backend.rpc.mockImplementation(realRpc);
    });

    it('AC-2: a failed save shows the Slovak save-error text', async () => {
      backend.state.saveFails = 'error';
      await fireEvent.press(radio('Leto'));
      await fireEvent.changeText(screen.getByLabelText('Rok', H), '2026');
      await fireEvent.changeText(screen.getByLabelText('Miesto', H), 'Slávia');
      await fireEvent.changeText(screen.getByLabelText('Kurt', H), '3');
      await fireEvent.press(radio('pondelok'));
      await pick('Začiatok, nezadané', timeOf('18:00'));
      await pick('Koniec, nezadané', timeOf('19:30'));
      await pick('Začiatok sezóny, nezadané', dateOf('2026-05-01'));
      await pick('Koniec sezóny, nezadané', dateOf('2026-09-30'));
      await fireEvent.press(button('Uložiť'));
      expect(await screen.findByTestId('save-error', H)).toHaveTextContent(
        'Tím sa nepodarilo uložiť. Skontroluj pripojenie a skús to znova.',
      );
    });
  });

  describe('AC-3: Add Team validation messages in Slovak', () => {
    beforeEach(async () => {
      await open('/add-team');
      await header('Pridať tím');
    });

    const err = (field: string) => screen.getByTestId(`error-${field}`, H);

    it('AC-3: saving an empty form shows every message in Slovak and nothing is sent', async () => {
      await fireEvent.changeText(screen.getByLabelText('Rok', H), '');
      await fireEvent.press(button('Uložiť'));
      expect(err('season')).toHaveTextContent('Vyber zimu alebo leto.');
      expect(err('year')).toHaveTextContent('Zadaj rok.');
      expect(err('place')).toHaveTextContent('Zadaj miesto.');
      expect(err('court')).toHaveTextContent('Zadaj kurt.');
      expect(err('weekday')).toHaveTextContent('Vyber deň v týždni.');
      expect(err('startTime')).toHaveTextContent('Vyber čas začiatku.');
      expect(err('endTime')).toHaveTextContent('Vyber čas konca.');
      expect(err('seasonStart')).toHaveTextContent('Vyber začiatok sezóny.');
      expect(err('seasonEnd')).toHaveTextContent('Vyber koniec sezóny.');
      expect(backend.rpc.mock.calls.filter(([name]) => name === 'create_team')).toHaveLength(0);
    });

    it('AC-3: invalid values show the Slovak messages for year, place, court and charges', async () => {
      await fireEvent.changeText(screen.getByLabelText('Rok', H), '12');
      await fireEvent.changeText(screen.getByLabelText('Miesto', H), 'Aaa Bbb Ccc');
      await fireEvent.changeText(screen.getByLabelText('Kurt', H), 'ABC');
      await fireEvent.changeText(screen.getByLabelText('Celková cena kurtu (EUR, nepovinné)', H), 'abc');
      await fireEvent.changeText(screen.getByLabelText('Cena na osobu (EUR, nepovinné)', H), '1.234');
      await fireEvent.press(button('Uložiť'));
      expect(err('year')).toHaveTextContent('Rok musí mať 4 číslice.');
      expect(err('place')).toHaveTextContent('Miesto môže mať najviac 2 slová a 30 znakov.');
      expect(err('court')).toHaveTextContent('Kurt môže mať najviac 2 znaky.');
      const amount = 'Zadaj sumu 0 alebo viac s najviac 2 desatinnými miestami.';
      expect(err('totalCharge')).toHaveTextContent(amount);
      expect(err('chargePerPerson')).toHaveTextContent(amount);
    });

    it('AC-3: an end time that is not after the start, and a season end before the start, show Slovak messages', async () => {
      await pick('Začiatok, nezadané', timeOf('19:00'));
      await pick('Koniec, nezadané', timeOf('18:00'));
      await pick('Začiatok sezóny, nezadané', dateOf('2026-09-30'));
      await pick('Koniec sezóny, nezadané', dateOf('2026-05-01'));
      await fireEvent.press(button('Uložiť'));
      expect(err('endTime')).toHaveTextContent('Koniec musí byť po začiatku.');
      expect(err('seasonEnd')).toHaveTextContent('Koniec sezóny nemôže byť pred jej začiatkom.');
    });

    it.each([
      ['a name that is too short', 'ab', 'email', 'ivana@example.com', 'Zadaj 3 až 20 znakov.'],
      ['an e-mail that is not an address', 'Ivana', 'email', 'nope', 'Toto nevyzerá ako e-mailová adresa.'],
      ['a WhatsApp number without the country code', 'Ivana', 'whatsapp', '0900 123 456', 'Použi medzinárodné číslo, napr. +421 900 000 000.'],
    ] as const)('AC-3: external player with %s shows the Slovak message', async (_label, name, kind, contact, expected) => {
      await fireEvent.press(radio(kind === 'email' ? 'E-mail' : 'WhatsApp'));
      await fireEvent.changeText(screen.getByLabelText('Meno hráča', H), name);
      await fireEvent.changeText(screen.getByLabelText('Kontakt', H), contact);
      await fireEvent.press(button('Pridať'));
      expect(await screen.findByTestId('external-error', H)).toHaveTextContent(expected);
    });

    it('AC-3: a duplicate name and a duplicate contact show the Slovak messages', async () => {
      const add = async (name: string, contact: string) => {
        await fireEvent.changeText(screen.getByLabelText('Meno hráča', H), name);
        await fireEvent.changeText(screen.getByLabelText('Kontakt', H), contact);
        await fireEvent.press(button('Pridať'));
      };
      await add('Ivana', 'ivana@example.com');
      await add('Ivana', 'other@example.com');
      expect(await screen.findByTestId('external-error', H)).toHaveTextContent('Toto meno už v zozname je.');
      await add('Marta', 'ivana@example.com');
      expect(await screen.findByTestId('external-error', H)).toHaveTextContent('Tento kontakt už v zozname je.');
    });
  });

  describe('AC-4: Manage Teams in Slovak', () => {
    it('AC-4: the heading is Slovak and each row has Slovak accessibility labels with the place unchanged', async () => {
      backend.seed(activeTeam(), inactiveTeam(), playedOnly());
      await open('/manage-teams');
      expect(await header('Spravovať tímy')).toBeTruthy();
      expect(await screen.findByRole('button', { name: /^Upraviť tím: .*Winter Hall/, ...H })).toBeTruthy();
      expect(button(/^Upraviť tím: .*Draždiak/)).toBeTruthy();
      expect(screen.getByRole('switch', { name: /^Aktívny: .*Winter Hall/, ...H })).toBeTruthy();
      expect(screen.getByRole('switch', { name: /^Aktívny: .*Draždiak/, ...H })).toBeTruthy();
      expect(queryButton(/^Edit team/)).toBeNull();
      expect(screen.queryByRole('switch', { name: /^Active:/, ...H })).toBeNull();
    });

    it('AC-4: an inactive team is marked "Neaktívny"', async () => {
      backend.seed(inactiveTeam());
      await open('/manage-teams');
      expect(await screen.findByText('Neaktívny', H)).toBeTruthy();
      expect(queryText('Inactive')).toBeNull();
    });

    it('AC-4: the empty text is Slovak', async () => {
      backend.seed(playedOnly());
      await open('/manage-teams');
      expect(await screen.findByTestId('manage-empty', H)).toHaveTextContent('Zatiaľ nevlastníš žiadny tím.');
    });

    it('AC-4: the load-error text and "Try again" are Slovak', async () => {
      backend.state.listFails = 'error';
      await open('/manage-teams');
      expect(await screen.findByTestId('manage-error', H)).toHaveTextContent(LOAD_ERROR);
      expect(button('Skúsiť znova')).toBeTruthy();
    });

    it('AC-4 + AC-7: the loading indicator is labelled in Slovak', async () => {
      backend.from.mockImplementationOnce(() => neverEnding());
      await open('/manage-teams');
      expect(await screen.findByLabelText('Načítavajú sa tvoje tímy', H)).toBeTruthy();
    });

    it('AC-4: the deactivate confirmation (question and buttons) is Slovak and the save-error text is Slovak', async () => {
      backend.seed(activeTeam());
      await open('/manage-teams');
      const sw = await screen.findByRole('switch', { name: /^Aktívny: .*Winter Hall/, ...H });
      await fireEvent(sw, 'valueChange', false);

      expect(alertSpy).toHaveBeenCalledTimes(1);
      const [title, , buttons] = alertSpy.mock.calls[0];
      expect(title).toBe('Deaktivovať tento tím?');
      expect(((buttons ?? []) as AlertButton[]).map((b) => b.text)).toEqual(['Zrušiť', 'Deaktivovať']);

      backend.state.saveFails = 'error';
      await act(async () => {
        ((buttons ?? []) as AlertButton[]).find((b) => b.text === 'Deaktivovať')?.onPress?.();
      });
      expect(await screen.findByTestId('manage-save-error', H)).toHaveTextContent(
        'Zmenu sa nepodarilo uložiť. Skontroluj pripojenie a skús to znova.',
      );
    });
  });

  describe('AC-5: Edit team in Slovak', () => {
    async function openEdit() {
      backend.seed(activeTeam(), inactiveTeam());
      await open('/edit-team?id=a1');
      await header('Upraviť tím');
      await screen.findByText('Peter', H);
    }

    it('AC-5: the title, the labels and the charge fields are Slovak', async () => {
      await openEdit();
      expect(text('Deň v týždni')).toBeTruthy();
      expect(button('Začiatok, 18:00')).toBeTruthy();
      expect(button('Koniec, 19:30')).toBeTruthy();
      expect(button('Začiatok sezóny, 2026-05-01')).toBeTruthy();
      expect(button('Koniec sezóny, 2026-09-30')).toBeTruthy();
      expect(screen.getByLabelText('Celková cena kurtu (EUR, nepovinné)', H)).toBeTruthy();
      expect(screen.getByLabelText('Cena na osobu (EUR, nepovinné)', H)).toBeTruthy();
      expect(button('Uložiť')).toBeTruthy();
      expect(queryButton('Save')).toBeNull();
      expect(queryText('Day of the week')).toBeNull();
    });

    it('AC-5 + AC-6: the day choices are the full Slovak names and the team\'s day is selected', async () => {
      await openEdit();
      for (const day of ['pondelok', 'utorok', 'streda', 'štvrtok', 'piatok', 'sobota', 'nedeľa']) {
        expect(radio(day)).toBeTruthy();
      }
      expect(radio('pondelok').props.accessibilityState?.checked).toBe(true);
      expect(radio('utorok').props.accessibilityState?.checked).toBe(false);
      expect(screen.queryByRole('radio', { name: 'Monday', ...H })).toBeNull();
    });

    it('AC-5: "Done" closes a picker in Slovak', async () => {
      await openEdit();
      await fireEvent.press(button('Začiatok, 18:00'));
      expect(button('Hotovo')).toBeTruthy();
    });

    it('AC-5 + AC-6: the current members list is Slovak; names stay as stored; owner and external are marked in Slovak', async () => {
      backend.state.usernames[ME] = 'Olga';
      await openEdit();
      expect(text('Súčasní členovia')).toBeTruthy();
      for (const name of ['Olga', 'Peter', 'Sunday', 'Ivana']) expect(text(name)).toBeTruthy();
      expect(text('vlastník')).toBeTruthy();
      expect(text('externý')).toBeTruthy();
      expect(button('Odstrániť Peter')).toBeTruthy();
      expect(queryButton('Remove Peter')).toBeNull();
      expect(queryText('owner')).toBeNull();
      expect(queryText('external')).toBeNull();
    });

    it('AC-5: removing a member asks in Slovak with the name filled in, then marks the member with the Slovak note', async () => {
      await openEdit();
      await fireEvent.press(button('Odstrániť Peter'));
      expect(alertSpy).toHaveBeenCalledTimes(1);
      const [title, , buttons] = alertSpy.mock.calls[0];
      expect(title).toBe('Odstrániť Peter z tohto tímu?');
      expect(((buttons ?? []) as AlertButton[]).map((b) => b.text)).toEqual(['Zrušiť', 'Odstrániť']);

      await act(async () => {
        ((buttons ?? []) as AlertButton[]).find((b) => b.text === 'Odstrániť')?.onPress?.();
      });
      expect(text('Odstráni sa po stlačení Uložiť')).toBeTruthy();
      expect(queryText('Will be removed when you press Save')).toBeNull();
    });

    it('AC-5: the member search and "chosen members" part is Slovak', async () => {
      await openEdit();
      expect(text('Členovia')).toBeTruthy();
      expect(screen.getByPlaceholderText('Hľadať podľa používateľského mena', H)).toBeTruthy();
      await fireEvent.changeText(screen.getByLabelText('Členovia', H), 'Ant');
      await settle();
      await fireEvent.press(await screen.findByRole('button', { name: 'Anton', ...H }));
      expect(text('Vybraní členovia')).toBeTruthy();
    });

    it('AC-5: a charge that is not an amount shows the Slovak message', async () => {
      await openEdit();
      await fireEvent.changeText(screen.getByLabelText('Celková cena kurtu (EUR, nepovinné)', H), 'abc');
      await fireEvent.press(button('Uložiť'));
      await settle();
      expect(await screen.findByTestId('error-totalCharge', H)).toHaveTextContent(
        'Zadaj sumu 0 alebo viac s najviac 2 desatinnými miestami.',
      );
    });

    it('AC-5: a failed save shows the Slovak save-error text', async () => {
      await openEdit();
      backend.state.detailsFails = 'error';
      await fireEvent.changeText(screen.getByLabelText('Celková cena kurtu (EUR, nepovinné)', H), '41');
      await fireEvent.press(button('Uložiť'));
      await settle();
      expect(await screen.findByTestId('save-error', H)).toHaveTextContent(
        'Zmeny sa nepodarilo uložiť. Skontroluj pripojenie a skús to znova.',
      );
    });

    it('AC-5: the load-error text of the team and "Try again" are Slovak', async () => {
      backend.seed(activeTeam());
      backend.state.listFails = 'error';
      await open('/edit-team?id=a1');
      expect(await screen.findByTestId('edit-load-error', H)).toHaveTextContent(
        'Tento tím sa nepodarilo načítať. Skontroluj pripojenie a skús to znova.',
      );
      expect(button('Skúsiť znova')).toBeTruthy();
    });

    it('AC-5 + AC-7: the loading indicator of the team is labelled in Slovak', async () => {
      backend.seed(activeTeam());
      backend.from.mockImplementationOnce(() => neverEnding());
      await open('/edit-team?id=a1');
      expect(await screen.findByLabelText('Načítava sa tím', H)).toBeTruthy();
    });

    it('AC-5: the members load-error text and "Try again" are Slovak', async () => {
      backend.seed(activeTeam());
      backend.state.rosterFails = 'error';
      await open('/edit-team?id=a1');
      expect(await screen.findByTestId('roster-error', H)).toHaveTextContent(
        'Členov sa nepodarilo načítať. Skontroluj pripojenie a skús to znova.',
      );
      expect(button('Skúsiť znova')).toBeTruthy();
    });

    it('AC-5 + AC-7: the members loading indicator is labelled in Slovak', async () => {
      backend.seed(activeTeam());
      hangRpc('team_roster');
      await open('/edit-team?id=a1');
      expect(await screen.findByLabelText('Načítavajú sa členovia', H)).toBeTruthy();
    });
  });

  describe('AC-6: season and day names on the Teams screens', () => {
    it('AC-6: My Teams shows the short Slovak day names Po Ut St Št Pi So Ne', async () => {
      backend.seed(...weekTeams());
      await open('/my-teams');
      await screen.findByTestId('team-row-w1', H);
      const expected = ['Po', 'Ut', 'St', 'Št', 'Pi', 'So', 'Ne'];
      expected.forEach((short, i) => {
        expect(within(rowOf(`w${i + 1}`)).getByText(short, H)).toBeTruthy();
      });
      for (const english of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) expect(queryText(english)).toBeNull();
    });

    it('AC-6: Manage Teams shows the short Slovak day names', async () => {
      backend.seed(...weekTeams());
      await open('/manage-teams');
      await screen.findByTestId('team-row-w1', H);
      // REQ-139 AC-10: Manage Teams rows show the long weekday names.
      ['pondelok', 'utorok', 'streda', 'štvrtok', 'piatok', 'sobota', 'nedeľa'].forEach((short, i) => {
        expect(within(rowOf(`w${i + 1}`)).getByText(short, H)).toBeTruthy();
      });
      for (const english of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) expect(queryText(english)).toBeNull();
    });

    it('AC-6: the place, the court and the names of players are shown exactly as stored (also English day and season words)', async () => {
      backend.seed(activeTeam());
      await open('/my-teams');
      expect(await screen.findByText('Winter Hall/A', H)).toBeTruthy();
      expect(within(rowOf('a1')).getByText('Po', H)).toBeTruthy();
      await fireEvent.press(within(rowOf('a1')).getByRole('button', H));
      expect(await screen.findByText('Sunday', H)).toBeTruthy();
      expect(text('Peter')).toBeTruthy();
      // "Sunday" is a member's name: it is not turned into "nedeľa".
      expect(queryText('nedeľa')).toBeNull();
    });

    it('AC-6: Edit team and Manage Teams keep the stored place and the member names', async () => {
      backend.seed(activeTeam());
      await open('/manage-teams');
      expect(await screen.findByRole('button', { name: /Winter Hall/, ...H })).toBeTruthy();
      expect(within(rowOf('a1')).getByText('Winter Hall/A', H)).toBeTruthy();
      expect(within(rowOf('a1')).getByText('pondelok', H)).toBeTruthy();
    });
  });

  describe('AC-7: accessibility labels are Slovak', () => {
    it('AC-7: on My Teams the buttons, the switch, the spinner and the retry button have Slovak labels only', async () => {
      backend.seed(activeTeam());
      await open('/my-teams');
      await screen.findByTestId('team-row-a1', H);
      expect(screen.getByLabelText('Pridať tím', H)).toBeTruthy();
      expect(screen.getByLabelText('Spravovať tímy', H)).toBeTruthy();
      expect(screen.getByLabelText('Zobraziť neaktívne tímy', H)).toBeTruthy();
      for (const english of ['Add Team', 'Manage Teams', 'Show inactive teams']) {
        expect(screen.queryByLabelText(english, H)).toBeNull();
      }
    });

    it('AC-7: on Edit team the remove buttons and date fields have Slovak labels with names unchanged', async () => {
      backend.seed(activeTeam());
      await open('/edit-team?id=a1');
      await screen.findByText('Peter', H);
      expect(screen.getByLabelText('Odstrániť Peter', H)).toBeTruthy();
      expect(screen.getByLabelText('Odstrániť Sunday', H)).toBeTruthy();
      expect(screen.getByLabelText('Začiatok, 18:00', H)).toBeTruthy();
      expect(screen.queryByLabelText(/^Remove /, H)).toBeNull();
      expect(screen.queryByLabelText(/^Start time/, H)).toBeNull();
    });
  });

  describe('AC-8: English, or a language that could not be read, keeps the English texts', () => {
    type Setup = [string, () => void];
    const languages: Setup[] = [
      ['English is saved', () => saveMemberLanguage('en')],
      ['the read returns an error', () => mockLanguage.getMyLanguage.mockResolvedValue({ ok: false })],
      ['the read is rejected', () => mockLanguage.getMyLanguage.mockRejectedValue(new Error('network'))],
      ['the value is unknown', () => saveMemberLanguage('de')],
    ];

    it.each(languages)('AC-8: My Teams is English when %s', async (_label, setup) => {
      setup();
      backend.seed(activeTeam(), inactiveTeam());
      await open('/my-teams');
      expect(await header('My Teams')).toBeTruthy();
      expect(button('Add Team')).toBeTruthy();
      expect(button('Manage Teams')).toBeTruthy();
      expect(text('Show inactive teams')).toBeTruthy();
      expect(within(await screen.findByTestId('team-row-a1', H)).getByText('Mon', H)).toBeTruthy();
      expect(queryText('Zobraziť neaktívne tímy')).toBeNull();
      await fireEvent(screen.getByRole('switch', { name: 'Show inactive teams', ...H }), 'valueChange', true);
      // REQ-120 replaced this: no marker text on My Teams rows; the row's accessibility label says it instead.
      expect(await screen.findByTestId('team-row-i1', H)).toBeTruthy();
      expect(String(within(rowOf('i1')).getByRole('button', H).props.accessibilityLabel ?? '')).toMatch(/inactive/i);
      await fireEvent.press(within(rowOf('a1')).getByRole('button', H));
      expect(await screen.findByText('Olga (owner)', H)).toBeTruthy();
      expect(text('Ivana (external)')).toBeTruthy();
    });

    it.each(languages)('AC-8: Add Team is English when %s', async (_label, setup) => {
      setup();
      await open('/add-team');
      expect(await header('Add Team')).toBeTruthy();
      for (const label of ['Season', 'Year', 'Place', 'Court', 'Day of the week', 'Members', 'External players']) {
        expect(text(label)).toBeTruthy();
      }
      expect(radio('Winter')).toBeTruthy();
      expect(radio('Summer')).toBeTruthy();
      expect(radio('Monday')).toBeTruthy();
      expect(radio('Sunday')).toBeTruthy();
      expect(button('Start time, not set')).toBeTruthy();
      expect(button('Save')).toBeTruthy();
      await fireEvent.changeText(screen.getByLabelText('Year', H), '');
      await fireEvent.press(button('Save'));
      expect(screen.getByTestId('error-season', H)).toHaveTextContent('Please choose Winter or Summer.');
      expect(screen.getByTestId('error-court', H)).toHaveTextContent('Please enter the court.');
      expect(queryText('Vyber zimu alebo leto.')).toBeNull();
    });

    it.each(languages)('AC-8: Manage Teams is English when %s', async (_label, setup) => {
      setup();
      backend.seed(activeTeam(), inactiveTeam());
      await open('/manage-teams');
      expect(await header('Manage Teams')).toBeTruthy();
      expect(await screen.findByRole('button', { name: /^Edit team: .*Winter Hall/, ...H })).toBeTruthy();
      expect(screen.getByRole('switch', { name: /^Active: .*Winter Hall/, ...H })).toBeTruthy();
      expect(text('Inactive')).toBeTruthy();
      expect(within(rowOf('i1')).getByText('Wednesday', H)).toBeTruthy();
      await fireEvent(screen.getByRole('switch', { name: /^Active: .*Winter Hall/, ...H }), 'valueChange', false);
      const [title, , buttons] = alertSpy.mock.calls[0];
      expect(title).toBe('Deactivate this team?');
      expect(((buttons ?? []) as AlertButton[]).map((b) => b.text)).toEqual(['Cancel', 'Deactivate']);
    });

    it('AC-8: the loading labels are the English ones as before', async () => {
      saveMemberLanguage('en');
      backend.seed(activeTeam());
      backend.from.mockImplementationOnce(() => neverEnding());
      await open('/my-teams');
      expect(await screen.findByLabelText('Loading your teams', H)).toBeTruthy();
    });

    it('AC-8: the English loading labels of Edit team and its members list are unchanged', async () => {
      saveMemberLanguage('en');
      backend.seed(activeTeam());
      hangRpc('team_roster');
      await open('/edit-team?id=a1');
      expect(await screen.findByLabelText('Loading the members', H)).toBeTruthy();
    });

    it('AC-8: the English loading label of the team on Edit team is unchanged', async () => {
      saveMemberLanguage('en');
      backend.seed(activeTeam());
      backend.from.mockImplementationOnce(() => neverEnding());
      await open('/edit-team?id=a1');
      expect(await screen.findByLabelText('Loading the team', H)).toBeTruthy();
    });

    it('AC-8: the English "Loading players" label is unchanged', async () => {
      saveMemberLanguage('en');
      backend.seed(activeTeam());
      hangRpc('team_players');
      await open('/my-teams');
      await fireEvent.press(within(await screen.findByTestId('team-row-a1', H)).getByRole('button', H));
      expect(await screen.findByLabelText('Loading players', H)).toBeTruthy();
    });

    it.each(languages)('AC-8: Edit team is English when %s', async (_label, setup) => {
      setup();
      backend.seed(activeTeam());
      await open('/edit-team?id=a1');
      expect(await header('Edit team')).toBeTruthy();
      await screen.findByText('Peter', H);
      expect(text('Current members')).toBeTruthy();
      expect(text('Day of the week')).toBeTruthy();
      expect(radio('Monday').props.accessibilityState?.checked).toBe(true);
      expect(button('Start time, 18:00')).toBeTruthy();
      expect(button('Remove Peter')).toBeTruthy();
      expect(screen.getByLabelText('Total court charge (EUR, optional)', H)).toBeTruthy();
      expect(button('Save')).toBeTruthy();
      await fireEvent.press(button('Remove Peter'));
      expect(alertSpy.mock.calls[0][0]).toBe('Remove Peter from this team?');
      expect(queryText('Súčasní členovia')).toBeNull();
    });
  });
});
