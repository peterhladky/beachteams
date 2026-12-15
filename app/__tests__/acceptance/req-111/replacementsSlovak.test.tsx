import { Alert, type AlertButton } from 'react-native';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import { createLanguageMock } from '../../helpers/languageMock';
import { offers } from '../../helpers/offersMock';
import { ME, playTeam } from '../../helpers/playsMock';

// Real route tree rendered by Expo Router's test renderer. Supabase (offers fake) and the language read of the
// profile service are mocked at the module boundary: no network.
type Row = {
  offer_id: string;
  play_date: string;
  charge: number | null;
  season: string;
  year: number;
  place: string;
  court: string;
  start_time: string;
  end_time: string;
  places_total: number;
  places_taken: number;
  i_hold_place: boolean;
  players: { name: string; is_owner: boolean; is_external: boolean; needs_replacement: boolean }[];
};

type Reply = () => Promise<{ data: unknown; error: unknown }>;

const mockServer = {
  rows: [] as Row[],
  listReply: null as Reply | null,
  applyReply: null as Reply | null,
  withdrawReply: null as Reply | null,
};

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => {
    const backend = require('../../helpers/offersMock').offers;
    return {
      auth: backend.client.auth,
      from: backend.from,
      rpc: (name: string, args?: Record<string, unknown>) => {
        if (name === 'my_replacement_offers') {
          if (mockServer.listReply) return mockServer.listReply();
          return Promise.resolve({ data: JSON.parse(JSON.stringify(mockServer.rows)), error: null });
        }
        if (name === 'apply_for_replacement_offer') {
          if (mockServer.applyReply) return mockServer.applyReply();
          const r = mockServer.rows.find((x) => x.offer_id === args?.p_offer);
          if (r) {
            r.places_taken += 1;
            r.i_hold_place = true;
          }
          return Promise.resolve({ data: 'applied', error: null });
        }
        if (name === 'withdraw_replacement_application') {
          if (mockServer.withdrawReply) return mockServer.withdrawReply();
          const r = mockServer.rows.find((x) => x.offer_id === args?.p_offer);
          if (r) {
            r.places_taken -= 1;
            r.i_hold_place = false;
          }
          return Promise.resolve({ data: null, error: null });
        }
        return backend.rpc(name, args ?? {});
      },
    };
  },
}));

const mockLanguage = createLanguageMock();
jest.mock('../../../src/services/profile', () => ({
  getMyLanguage: (userId: string) => mockLanguage.getMyLanguage(userId),
}));

const APP_DIR = './src/app';
const H = { hidden: true } as const;
const realRpc = offers.rpc.getMockImplementation()!;

// Only `Date` is faked, so "today" is fixed while promises and timers run as usual.
const REAL_TIMERS_KEPT = [
  'hrtime',
  'nextTick',
  'performance',
  'queueMicrotask',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'requestIdleCallback',
  'cancelIdleCallback',
  'setImmediate',
  'clearImmediate',
  'setInterval',
  'clearInterval',
  'setTimeout',
  'clearTimeout',
] as const;

// Today is Monday 2026-06-15. The team plays every Monday: 06-15 today, 06-22 future.
const TODAY = '2026-06-15';
const FUTURE = '2026-06-22';
const OWNER = 'user-owner';
const MEMBER = 'user-member';
const EXTERNAL = 'ext-1';

const NEVER = () => new Promise<never>(() => undefined);

const row = (over: Partial<Row> = {}): Row => ({
  offer_id: 'o1',
  play_date: '2026-06-22',
  charge: 12.5,
  season: 'summer',
  year: 2026,
  place: 'Alpha Beach',
  court: '3',
  start_time: '18:00:00',
  end_time: '20:00:00',
  places_total: 2,
  places_taken: 0,
  i_hold_place: false,
  players: [
    { name: 'Olivia Owner', is_owner: true, is_external: false, needs_replacement: false },
    { name: 'Mia Member', is_owner: false, is_external: false, needs_replacement: true },
    { name: 'Zoe Extern', is_owner: false, is_external: true, needs_replacement: true },
  ],
  ...over,
});

let alertSpy: jest.SpyInstance;

function saveMemberLanguage(language: string) {
  mockLanguage.getMyLanguage.mockResolvedValue({ ok: true, language });
}

beforeEach(() => {
  offers.reset();
  offers.rpc.mockImplementation(realRpc);
  mockServer.rows = [];
  mockServer.listReply = null;
  mockServer.applyReply = null;
  mockServer.withdrawReply = null;
  mockLanguage.getMyLanguage.mockReset();
  saveMemberLanguage('sk');
  jest.useFakeTimers({ now: new Date(`${TODAY}T12:00:00`), doNotFake: [...REAL_TIMERS_KEPT] });
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);

  offers.plays.seed(playTeam({ id: 't1', member_ids: [ME, OWNER, MEMBER], place: 'Alpha', court: '3' }));
  offers.plays.state.names = {
    t1: [
      { name: 'Olivia Owner', is_owner: true, is_external: false },
      { name: 'Mia Member', is_owner: false, is_external: false },
      { name: 'Zoe Extern', is_owner: false, is_external: true },
    ],
  };
  offers.state.players = {
    t1: [
      { user_id: OWNER, external_id: null, name: 'Olivia Owner', is_owner: true, is_me: false, in_offer: false },
      { user_id: ME, external_id: null, name: 'Ivan Myself', is_owner: false, is_me: true, in_offer: false },
      { user_id: MEMBER, external_id: null, name: 'Mia Member', is_owner: false, is_me: false, in_offer: false },
      { user_id: null, external_id: EXTERNAL, name: 'Zoe Extern', is_owner: false, is_me: false, in_offer: false },
    ],
  };
  offers.state.users = [
    { id: OWNER, username: 'Olivia Owner' },
    { id: ME, username: 'Ivan Myself' },
    { id: MEMBER, username: 'Mia Member' },
    { id: 'u-cand-1', username: 'Carla Candidate' },
  ];
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

/** Makes the database function `name` never answer, so that the screen stays in its loading state. */
function hangRpc(name: string) {
  offers.rpc.mockImplementation((rpcName: string, args: Record<string, unknown>) =>
    rpcName === name ? NEVER() : realRpc(rpcName, args),
  );
}

const open = (url: string) => renderRouter(APP_DIR, { initialUrl: url });
const q = {
  button: (name: string | RegExp) => screen.queryByRole('button', { name, ...H }),
  text: (value: string | RegExp) => screen.queryByText(value, H),
  label: (value: string | RegExp) => screen.queryByLabelText(value, H),
};

async function openCalendar() {
  await open('/');
  await screen.findByRole('button', { name: 'Predošlý mesiac', ...H });
}

async function openPopup(date: string) {
  await openCalendar();
  const cell = await screen.findByTestId(`day-${date}`, H);
  await fireEvent.press(await within(cell).findByRole('button', { name: /Alpha/, ...H }));
  await screen.findByText('Mia Member', H);
}

async function openForm(date: string = TODAY) {
  await openPopup(date);
  await fireEvent.press(await screen.findByRole('button', { name: 'Hľadať náhradu', ...H }));
  await screen.findByRole('button', { name: 'Uložiť ponuku', ...H });
}

const box = (name: RegExp) => screen.getByRole('checkbox', { name, ...H });
const save = () => fireEvent.press(screen.getByRole('button', { name: 'Uložiť ponuku', ...H }));
const chargeField = () => screen.getByLabelText('Cena na hráča v eurách, nepovinné', H);

async function openReplacements() {
  await open('/my-replacements');
  await screen.findByRole('tab', { name: 'Moje náhrady', ...H });
}

const card = (id: string) => screen.findByTestId(`offer-card-${id}`, H);
const cardNow = (id: string) => within(screen.getByTestId(`offer-card-${id}`, H));

function lastAlert() {
  const [title, message, buttons] = alertSpy.mock.calls[alertSpy.mock.calls.length - 1];
  return { title: String(title ?? ''), message: String(message ?? ''), buttons: (buttons ?? []) as AlertButton[] };
}

async function pressAlert(label: string) {
  const b = lastAlert().buttons.find((x) => x.text === label);
  await act(async () => {
    b?.onPress?.();
  });
}

describe('REQ-111: Show Play calendar and replacements in English or Slovak', () => {
  // ---------------------------------------------------------------- AC-1
  describe('Play calendar', () => {
    it('AC-1: the month title uses the Slovak month name', async () => {
      await openCalendar();
      expect(await screen.findByText('jún 2026', H)).toBeTruthy();
      expect(q.text('June 2026')).toBeNull();
    });

    it('AC-1: the month names of the neighbour months are Slovak too', async () => {
      await openCalendar();
      await fireEvent.press(screen.getByRole('button', { name: 'Nasledujúci mesiac', ...H }));
      expect(await screen.findByText('júl 2026', H)).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: 'Predošlý mesiac', ...H }));
      await fireEvent.press(screen.getByRole('button', { name: 'Predošlý mesiac', ...H }));
      expect(await screen.findByText('máj 2026', H)).toBeTruthy();
    });

    it('AC-1: the weekday header shows Po Ut St Št Pi So Ne and no English day names', async () => {
      await openCalendar();
      for (const day of ['Po', 'Ut', 'St', 'Št', 'Pi', 'So', 'Ne']) {
        expect(screen.getAllByText(day, H)).toHaveLength(1);
      }
      for (const day of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) expect(q.text(day)).toBeNull();
    });

    it('AC-1: the previous/next buttons use the Slovak texts and the English ones are gone', async () => {
      await openCalendar();
      expect(screen.getByRole('button', { name: 'Nasledujúci mesiac', ...H })).toBeTruthy();
      expect(q.button('Previous month')).toBeNull();
      expect(q.button('Next month')).toBeNull();
    });

    it('AC-1: the label of today is "<day>, dnes"', async () => {
      await openCalendar();
      expect(screen.getByLabelText('15, dnes', H)).toBeTruthy();
      expect(q.label('15, today')).toBeNull();
    });

    it('AC-1: a month without plays shows the Slovak empty text', async () => {
      offers.plays.state.teams = [];
      await openCalendar();
      expect(await screen.findByText('Tento mesiac nie sú žiadne hry.', H)).toBeTruthy();
      expect(q.text('No plays this month.')).toBeNull();
    });

    it('AC-1: the calendar entry has a Slovak accessible label with the typed place and court', async () => {
      await openCalendar();
      const entries = await screen.findAllByRole('button', { name: 'Hra: Alpha, kurt 3, 18:00 až 19:30', ...H });
      expect(entries.length).toBeGreaterThan(0);
      expect(screen.queryAllByRole('button', { name: /^Play at/, ...H })).toHaveLength(0);
    });

    // -------------------------------------------------------------- AC-2
    it('AC-2: while the plays load, the loading label is Slovak', async () => {
      offers.plays.state.playsGate = NEVER();
      await open('/');
      expect(await screen.findByLabelText('Načítavajú sa hry', H)).toBeTruthy();
      expect(q.label('Loading plays')).toBeNull();
    });

    it.each([
      ['no network', 'reject' as const],
      ['a server error', 'error' as const],
    ])('AC-2: when the plays fail to load (%s) the error text is Slovak', async (_l, kind) => {
      offers.plays.state.playsFails = kind;
      await open('/');
      expect(
        await screen.findByText('Hry sa nepodarilo načítať. Skontroluj pripojenie a skús to znova.', H),
      ).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Skúsiť znova', ...H })).toBeTruthy();
      expect(q.text(/Could not load/)).toBeNull();
      expect(q.text(/secret-detail/)).toBeNull();
    });
  });

  // ---------------------------------------------------------------- AC-3
  describe('Play pop-up', () => {
    it('AC-3: the pop-up has the Slovak title, the Close button and the Slovak player tags', async () => {
      await openPopup(FUTURE);
      expect(screen.getByRole('header', { name: 'Hráči', ...H })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Zavrieť', ...H })).toBeTruthy();
      expect(screen.getByText('(majiteľ)', H)).toBeTruthy();
      expect(screen.getByText('(externý)', H)).toBeTruthy();
      expect(q.button('Close')).toBeNull();
      expect(q.text('(owner)')).toBeNull();
      expect(q.text('(external)')).toBeNull();
    });

    it('AC-3: while the players load, the loading label is Slovak', async () => {
      hangRpc('play_player_names');
      await openCalendar();
      const cell = await screen.findByTestId(`day-${FUTURE}`, H);
      await fireEvent.press(await within(cell).findByRole('button', { name: /Alpha/, ...H }));
      expect(await screen.findByLabelText('Načítavajú sa hráči', H)).toBeTruthy();
      expect(q.label('Loading players')).toBeNull();
    });

    it('AC-3: when the players fail to load, the error text is Slovak', async () => {
      offers.plays.state.namesFails = 'reject';
      await openCalendar();
      const cell = await screen.findByTestId(`day-${FUTURE}`, H);
      await fireEvent.press(await within(cell).findByRole('button', { name: /Alpha/, ...H }));
      expect(await screen.findByText('Hráčov sa nepodarilo načítať. Skús to znova.', H)).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Skúsiť znova', ...H })).toBeTruthy();
      expect(q.text(/Could not load/)).toBeNull();
    });

    it('AC-3: with no players the empty text is Slovak', async () => {
      offers.plays.state.names = { t1: [] };
      await openCalendar();
      const cell = await screen.findByTestId(`day-${FUTURE}`, H);
      await fireEvent.press(await within(cell).findByRole('button', { name: /Alpha/, ...H }));
      expect(await screen.findByText('Nie sú žiadni hráči.', H)).toBeTruthy();
      expect(q.text('No players to show.')).toBeNull();
    });

    it('AC-3: a replacement is marked "(N)" with the label "náhrada" and the typed name stays unchanged', async () => {
      offers.plays.state.replacements[`t1|${FUTURE}`] = ['Rita Replace'];
      await openPopup(FUTURE);
      expect(await screen.findByText('Rita Replace', H)).toBeTruthy();
      expect(screen.getAllByText('(N)', H)).toHaveLength(1);
      expect(screen.getByLabelText('náhrada', H)).toBeTruthy();
      expect(q.text('(R)')).toBeNull();
      expect(q.label('replacement')).toBeNull();
    });

    it('AC-3: when the replacements fail to load, the error text is Slovak', async () => {
      offers.plays.state.replacementsFails = 'reject';
      await openPopup(FUTURE);
      expect(await screen.findByText('Náhrady sa nepodarilo načítať. Skús to znova.', H)).toBeTruthy();
      expect(q.text(/Could not load the replacements/)).toBeNull();
    });
  });

  // ---------------------------------------------------------------- AC-4
  describe('Replacement offer form', () => {
    it('AC-4: the button, the title and the headings are Slovak', async () => {
      await openForm();
      expect(screen.getByRole('header', { name: 'Ponuka náhrady', ...H })).toBeTruthy();
      expect(screen.getByRole('header', { name: 'Kto potrebuje náhradu?', ...H })).toBeTruthy();
      expect(screen.getByRole('header', { name: 'Cena na hráča (EUR, nepovinné)', ...H })).toBeTruthy();
      expect(screen.getByRole('header', { name: 'Koho osloviť? (nepovinné)', ...H })).toBeTruthy();
      expect(chargeField()).toBeTruthy();
      expect(screen.getByText('Ak nikoho nevyberieš, ponuku dostane každý hráč.', H)).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Zrušiť', ...H })).toBeTruthy();
      expect(q.text('Replacement offer')).toBeNull();
      expect(q.text('Who needs a replacement?')).toBeNull();
      expect(q.button('Save offer')).toBeNull();
      expect(q.button('Cancel')).toBeNull();
    });

    it('AC-4: my own row carries "ty" and a selected row carries "Vybraný"', async () => {
      await openForm();
      expect(box(/Ivan Myself.*\(ty\)/)).toBeTruthy();
      expect(q.text('Vybraný')).toBeNull();
      await fireEvent.press(box(/Mia Member/));
      expect(screen.getAllByText('Vybraný', H)).toHaveLength(1);
      expect(q.text('Selected')).toBeNull();
    });

    it('AC-4: a player already in an offer carries "Už v ponuke"', async () => {
      offers.state.players.t1[2] = { ...offers.state.players.t1[2], in_offer: true }; // Mia Member
      await openForm();
      expect(screen.getAllByText('Už v ponuke', H)).toHaveLength(1);
      expect(q.text('Already in an offer')).toBeNull();
    });

    it('AC-4: with no possible replacements the empty text is Slovak', async () => {
      offers.state.users = [];
      await openForm();
      expect(screen.getByText('Zatiaľ nie sú iní registrovaní používatelia.', H)).toBeTruthy();
      expect(q.text('No other registered users yet.')).toBeNull();
    });

    it('AC-4: while the form loads, the loading label is Slovak', async () => {
      hangRpc('replacement_offer_players');
      await openPopup(FUTURE);
      await fireEvent.press(await screen.findByRole('button', { name: 'Hľadať náhradu', ...H }));
      expect(await screen.findByLabelText('Načítava sa formulár ponuky', H)).toBeTruthy();
      expect(q.label('Loading the offer form')).toBeNull();
    });

    it('AC-4: when the form cannot be loaded, the error text and the retry button are Slovak', async () => {
      offers.state.loadFails = 'reject';
      await openPopup(FUTURE);
      await fireEvent.press(await screen.findByRole('button', { name: 'Hľadať náhradu', ...H }));
      expect(
        await screen.findByText('Formulár sa nepodarilo načítať. Skontroluj pripojenie a skús to znova.', H),
      ).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Skúsiť znova', ...H })).toBeTruthy();
      expect(q.text(/Could not load the form/)).toBeNull();
    });

    // -------------------------------------------------------------- AC-5
    it('AC-5: saving with no player selected shows the Slovak message', async () => {
      await openForm();
      await save();
      const alert = await screen.findByRole('alert', H);
      expect(within(alert).getByText('Vyber aspoň jedného hráča.', H)).toBeTruthy();
      expect(offers.saves()).toHaveLength(0);
    });

    it('AC-5: saving with an invalid charge shows the Slovak message', async () => {
      await openForm();
      await fireEvent.press(box(/Mia Member/));
      await fireEvent.changeText(chargeField(), '101');
      await save();
      const alert = await screen.findByRole('alert', H);
      expect(
        within(alert).getByText('Zadaj cenu od 0 do 100 eur s najviac 2 desatinnými miestami.', H),
      ).toBeTruthy();
      expect(offers.saves()).toHaveLength(0);
    });

    it.each([
      ['a failing save (server error)', 'error' as const, 'Ponuku sa nepodarilo uložiť. Skús to znova.'],
      ['a failing save (no network)', 'reject' as const, 'Ponuku sa nepodarilo uložiť. Skús to znova.'],
      [
        'a duplicate player',
        'duplicate' as const,
        'Jeden z hráčov je už v ponuke na túto hru. Zavri formulár a otvor ho znova.',
      ],
    ])('AC-5: %s shows the Slovak message', async (_l, kind, message) => {
      offers.state.saveFails = kind;
      await openForm();
      await fireEvent.press(box(/Mia Member/));
      await save();
      const alert = await screen.findByRole('alert', H);
      expect(within(alert).getByText(message, H)).toBeTruthy();
      expect(q.text(/secret-detail|23505|XX000/)).toBeNull();
    });

    it('AC-5: a saved offer shows the Slovak confirmation', async () => {
      await openForm();
      await fireEvent.press(box(/Mia Member/));
      await save();
      expect(await screen.findByText('Ponuka je uložená.', H)).toBeTruthy();
      expect(q.text('Offer saved.')).toBeNull();
      expect(offers.saves()).toHaveLength(1);
    });
  });

  // ---------------------------------------------------------------- AC-6
  describe('My replacements', () => {
    it('AC-6: the heading and the empty text are Slovak', async () => {
      await openReplacements();
      expect(screen.getByRole('header', { name: 'Moje náhrady', ...H })).toBeTruthy();
      expect(await screen.findByText('Momentálne pre teba nie sú žiadne ponuky náhrad.', H)).toBeTruthy();
      expect(q.text('No replacement offers for you right now.')).toBeNull();
    });

    it('AC-6: while the offers load, the loading label is Slovak', async () => {
      mockServer.listReply = NEVER;
      await openReplacements();
      expect(await screen.findByLabelText('Načítavajú sa ponuky náhrad', H)).toBeTruthy();
      expect(q.label('Loading replacement offers')).toBeNull();
    });

    it.each([
      ['server error', async () => ({ data: null, error: { message: 'internal: offer-secret-detail', code: 'XX000' } })],
      [
        'network failure',
        async (): Promise<never> => {
          throw new TypeError('Network request failed secret-detail');
        },
      ],
    ] as [string, Reply][])('AC-6: when loading fails (%s) the error and the retry button are Slovak', async (_n, failing) => {
      mockServer.listReply = failing;
      await openReplacements();
      expect(
        await screen.findByText('Ponuky náhrad sa nepodarilo načítať. Skontroluj pripojenie a skús to znova.', H),
      ).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Skúsiť znova', ...H })).toBeTruthy();
      expect(q.text(/secret|Could not load/)).toBeNull();
    });

    it('AC-6: a card shows the Slovak charge, tags, places, buttons and keeps typed text unchanged', async () => {
      mockServer.rows = [row({ offer_id: 'o1', places_total: 3, places_taken: 1 })];
      await openReplacements();
      await card('o1');
      const c = cardNow('o1');
      expect(c.getByText(/12[.,]50 EUR/, H)).toBeTruthy(); // the amount format stays as it is
      expect(c.getAllByText('Potrebuje náhradu', H)).toHaveLength(2);
      expect(c.getByText('Majiteľ', H)).toBeTruthy();
      expect(c.getByText('Obsadené miesta: 1 z 3', H)).toBeTruthy();
      expect(c.getByRole('button', { name: 'Prihlásiť sa', ...H })).toBeTruthy();
      expect(c.getByText('Po 22.06.2026', H)).toBeTruthy();
      expect(c.getByText(/Alpha Beach\/3/, H)).toBeTruthy();
      expect(c.getByText('Olivia Owner', H)).toBeTruthy();
      expect(c.getByText('Mia Member', H)).toBeTruthy();
      expect(c.getByText('Zoe Extern', H)).toBeTruthy();
      expect(c.queryByText(/^Team\b/, H)).toBeNull();
      expect(c.queryByText('Needs replacement', H)).toBeNull();
      expect(c.queryByText('Owner', H)).toBeNull();
      expect(c.queryByText(/places taken/, H)).toBeNull();
      expect(c.queryByRole('button', { name: 'Apply', ...H })).toBeNull();
    });

    it('AC-6: an offer without charge shows "Bez poplatku"', async () => {
      mockServer.rows = [row({ charge: null })];
      await openReplacements();
      await card('o1');
      expect(cardNow('o1').getByText('Bez poplatku', H)).toBeTruthy();
      expect(cardNow('o1').queryByText('No charge', H)).toBeNull();
    });

    it('AC-6: a card with my place shows "Máš miesto" and "Vziať prihlášku späť"', async () => {
      mockServer.rows = [row({ places_total: 2, places_taken: 2, i_hold_place: true })];
      await openReplacements();
      await card('o1');
      const c = cardNow('o1');
      expect(c.getByText('Máš miesto', H)).toBeTruthy();
      expect(c.getByText('Obsadené miesta: 2 z 2', H)).toBeTruthy();
      expect(c.getByRole('button', { name: 'Vziať prihlášku späť', ...H })).toBeTruthy();
      expect(c.queryByText('You have a place', H)).toBeNull();
      expect(c.queryByRole('button', { name: 'Take back my application', ...H })).toBeNull();
    });

    it('AC-6: the numbers of each card are filled in', async () => {
      mockServer.rows = [
        row({ offer_id: 'a', places_total: 2, places_taken: 0 }),
        row({ offer_id: 'b', places_total: 4, places_taken: 3, place: 'Bravo Court' }),
      ];
      await openReplacements();
      await card('b');
      expect(cardNow('a').getByText('Obsadené miesta: 0 z 2', H)).toBeTruthy();
      expect(cardNow('b').getByText('Obsadené miesta: 3 z 4', H)).toBeTruthy();
    });

    it('AC-6: the apply confirmation has the Slovak title, charge, and buttons', async () => {
      mockServer.rows = [row({ charge: 12.5 })];
      await openReplacements();
      await card('o1');
      await fireEvent.press(cardNow('o1').getByRole('button', { name: 'Prihlásiť sa', ...H }));
      expect(alertSpy).toHaveBeenCalledTimes(1);
      const a = lastAlert();
      expect(a.title).toBe('Prihlásiť sa na túto ponuku?');
      expect(a.message).toMatch(/^Cena: 12[.,]50 EUR$/);
      expect(a.buttons.map((b) => b.text).sort()).toEqual(['Prihlásiť sa', 'Zrušiť'].sort());
    });

    it('AC-6: the apply confirmation of an offer without charge says "Cena: Bez poplatku"', async () => {
      mockServer.rows = [row({ charge: null })];
      await openReplacements();
      await card('o1');
      await fireEvent.press(cardNow('o1').getByRole('button', { name: 'Prihlásiť sa', ...H }));
      expect(lastAlert().message).toBe('Cena: Bez poplatku');
    });

    // -------------------------------------------------------------- AC-7
    it.each([
      ['server error', async () => ({ data: null, error: { message: 'internal: offer-secret-detail', code: 'XX000' } })],
      [
        'network failure',
        async (): Promise<never> => {
          throw new TypeError('Network request failed secret-detail');
        },
      ],
    ] as [string, Reply][])('AC-7: when applying fails (%s) the Slovak error is shown', async (_n, failing) => {
      mockServer.rows = [row({ places_total: 2, places_taken: 1 })];
      mockServer.applyReply = failing;
      await openReplacements();
      await card('o1');
      await fireEvent.press(cardNow('o1').getByRole('button', { name: 'Prihlásiť sa', ...H }));
      await pressAlert('Prihlásiť sa');
      expect(await screen.findByText('Prihlásenie sa nepodarilo. Skús to znova.', H)).toBeTruthy();
      expect(q.text('Could not apply. Please try again.')).toBeNull();
      expect(q.text(/secret|XX000/)).toBeNull();
    });

    it.each([
      ['server error', async () => ({ data: null, error: { message: 'internal: offer-secret-detail', code: 'XX000' } })],
      [
        'network failure',
        async (): Promise<never> => {
          throw new TypeError('Network request failed secret-detail');
        },
      ],
    ] as [string, Reply][])('AC-7: when taking back fails (%s) the Slovak error is shown', async (_n, failing) => {
      mockServer.rows = [row({ places_total: 2, places_taken: 2, i_hold_place: true })];
      mockServer.withdrawReply = failing;
      await openReplacements();
      await card('o1');
      await fireEvent.press(cardNow('o1').getByRole('button', { name: 'Vziať prihlášku späť', ...H }));
      expect(await screen.findByText('Prihlášku sa nepodarilo vziať späť. Skús to znova.', H)).toBeTruthy();
      expect(q.text('Could not take back your application. Please try again.')).toBeNull();
      expect(q.text(/secret|XX000/)).toBeNull();
    });

    it('AC-7: when the offer is already full, the Slovak text is shown', async () => {
      mockServer.rows = [row({ offer_id: 'o1', places_total: 1, places_taken: 0 }), row({ offer_id: 'o2', place: 'Bravo Court' })];
      mockServer.applyReply = async () => {
        mockServer.rows = mockServer.rows.filter((r) => r.offer_id !== 'o1');
        return { data: 'full', error: null };
      };
      await openReplacements();
      await card('o1');
      await fireEvent.press(cardNow('o1').getByRole('button', { name: 'Prihlásiť sa', ...H }));
      await pressAlert('Prihlásiť sa');
      expect(await screen.findByText('Táto ponuka je už plná.', H)).toBeTruthy();
      expect(q.text('This offer is already full.')).toBeNull();
      await waitFor(() => expect(screen.queryByTestId('offer-card-o1', H)).toBeNull());
    });
  });

  // ---------------------------------------------------------------- AC-8
  describe('English and typed text', () => {
    beforeEach(() => {
      saveMemberLanguage('en');
    });

    it('AC-8: in English the calendar shows the English month, day names and texts', async () => {
      await open('/');
      await screen.findByRole('button', { name: 'Previous month', ...H });
      expect(await screen.findByText('June 2026', H)).toBeTruthy();
      for (const day of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) {
        expect(screen.getAllByText(day, H)).toHaveLength(1);
      }
      expect(screen.getByRole('button', { name: 'Next month', ...H })).toBeTruthy();
      expect(screen.getByLabelText('15, today', H)).toBeTruthy();
      expect(
        (await screen.findAllByRole('button', { name: 'Play at Alpha court 3, 18:00 to 19:30', ...H })).length,
      ).toBeGreaterThan(0);
      expect(q.text('jún 2026')).toBeNull();
      expect(q.button('Predošlý mesiac')).toBeNull();
    });

    it('AC-8: in English the pop-up and the offer form use the English texts', async () => {
      offers.plays.state.replacements[`t1|${FUTURE}`] = ['Rita Replace'];
      await open('/');
      await screen.findByRole('button', { name: 'Previous month', ...H });
      const cell = await screen.findByTestId(`day-${FUTURE}`, H);
      await fireEvent.press(await within(cell).findByRole('button', { name: /Alpha/, ...H }));
      await screen.findByText('Mia Member', H);
      expect(screen.getByRole('header', { name: 'Players', ...H })).toBeTruthy();
      expect(screen.getByText('(owner)', H)).toBeTruthy();
      expect(screen.getByText('(external)', H)).toBeTruthy();
      expect(await screen.findByText('(R)', H)).toBeTruthy();
      expect(screen.getByLabelText('replacement', H)).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: 'Call for replacement', ...H }));
      await screen.findByRole('button', { name: 'Save offer', ...H });
      expect(screen.getByRole('header', { name: 'Replacement offer', ...H })).toBeTruthy();
      expect(screen.getByRole('checkbox', { name: /Ivan Myself.*\(you\)/, ...H })).toBeTruthy();
      expect(q.text('Hľadať náhradu')).toBeNull();
    });

    it('AC-8: in English My replacements shows the English texts and the English date', async () => {
      mockServer.rows = [row({ places_total: 3, places_taken: 1 })];
      await open('/my-replacements');
      await screen.findByRole('tab', { name: 'My replacements', ...H });
      await card('o1');
      const c = cardNow('o1');
      expect(c.getByText('1 of 3 places taken', H)).toBeTruthy();
      expect(c.getAllByText('Needs replacement', H)).toHaveLength(2);
      expect(c.getByText('Owner', H)).toBeTruthy();
      expect(c.getByText('Mon 22.06.2026', H)).toBeTruthy();
      expect(c.getByText(/^Team /, H)).toBeTruthy();
      expect(c.getByRole('button', { name: 'Apply', ...H })).toBeTruthy();
    });

    it('AC-8: in English the apply confirmation reads "Charge: ..."', async () => {
      mockServer.rows = [row({ charge: 12.5 })];
      await open('/my-replacements');
      await screen.findByRole('tab', { name: 'My replacements', ...H });
      await card('o1');
      await fireEvent.press(cardNow('o1').getByRole('button', { name: 'Apply', ...H }));
      const a = lastAlert();
      expect(a.title).toBe('Apply for this offer?');
      expect(a.message).toMatch(/^Charge: 12[.,]50 EUR$/);
    });

    it.each([
      ['en', 'Winter Hall'],
      ['sk', 'Winter Hall'],
    ])('AC-8: typed text is shown unchanged in the pop-up and the calendar (language %s)', async (language) => {
      saveMemberLanguage(language);
      offers.plays.state.teams = [
        playTeam({ id: 't1', member_ids: [ME, OWNER], place: 'Winter Hall', court: 'A', weekday: 1 }),
      ];
      offers.plays.state.names = {
        t1: [
          { name: 'Sunday', is_owner: false, is_external: false },
          { name: 'Marec Streda', is_owner: false, is_external: false },
        ],
      };
      await open('/');
      const cell = await screen.findByTestId(`day-${FUTURE}`, H);
      await fireEvent.press(await within(cell).findByRole('button', { name: /Winter Hall/, ...H }));
      expect(await screen.findByText('Sunday', H)).toBeTruthy();
      expect(screen.getByText('Marec Streda', H)).toBeTruthy();
      expect(screen.getByText('Winter Hall A, 18:00 - 19:30', H)).toBeTruthy();
    });

    it.each(['en', 'sk'])('AC-8: typed text is shown unchanged on a card (language %s)', async (language) => {
      saveMemberLanguage(language);
      mockServer.rows = [
        row({
          place: 'Winter Hall',
          court: 'Sunday',
          players: [{ name: 'Sunday Marec', is_owner: false, is_external: false, needs_replacement: true }],
        }),
      ];
      await open('/my-replacements');
      await card('o1');
      expect(cardNow('o1').getByText('Winter Hall/Sunday', H)).toBeTruthy();
      expect(cardNow('o1').getByText('Sunday Marec', H)).toBeTruthy();
    });
  });
});
