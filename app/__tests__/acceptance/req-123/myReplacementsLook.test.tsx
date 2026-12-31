import { Alert, type AlertButton, StyleSheet } from 'react-native';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import type { TestInstance } from 'test-renderer';

import { fillOf, guaranteedHeight, hasNoOldBlue, hasSolidVariantC } from '../../helpers/buttonLook';
import { createLanguageMock } from '../../helpers/languageMock';
import { offers } from '../../helpers/offersMock';
import { guaranteedHeight as rowHeight, hasNoStrongFrame, verticalPadding } from '../../helpers/rowStyle';

type PlayerRow = { name: string; is_owner: boolean; is_external: boolean; needs_replacement: boolean };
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
  players: PlayerRow[];
};
type Reply = () => Promise<{ data: unknown; error: unknown }>;

const server = { rows: [] as Row[], listReply: null as Reply | null, applyReply: null as Reply | null };
const mockList = jest.fn();
const mockApply = jest.fn();
const mockWithdraw = jest.fn();

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => {
    const backend = require('../../helpers/offersMock').offers;
    return {
      auth: backend.client.auth,
      from: backend.from,
      rpc: (name: string, args?: Record<string, unknown>) => {
        if (name === 'my_replacement_offers') {
          mockList(name, args);
          if (server.listReply) return server.listReply();
          return Promise.resolve({ data: JSON.parse(JSON.stringify(server.rows)), error: null });
        }
        if (name === 'apply_for_replacement_offer') {
          mockApply(name, args);
          if (server.applyReply) return server.applyReply();
          return Promise.resolve({ data: 'applied', error: null });
        }
        if (name === 'withdraw_replacement_application') {
          mockWithdraw(name, args);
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
const OLD_BLUE = '#0033A0';
const WHITE = '#ffffff';

// Seeded offers differ in every value read by a single-match query.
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
  places_total: 3,
  places_taken: 1,
  i_hold_place: false,
  players: [
    { name: 'Olivia Owner', is_owner: true, is_external: false, needs_replacement: false },
    { name: 'Mia Member', is_owner: false, is_external: false, needs_replacement: true },
    { name: 'Zoe Extern', is_owner: false, is_external: true, needs_replacement: true },
  ],
  ...over,
});
const second = () =>
  row({
    offer_id: 'o2',
    place: 'Bravo Court',
    court: '7',
    play_date: '2026-06-29',
    charge: null,
    start_time: '19:00:00',
    end_time: '21:00:00',
    places_total: 2,
    places_taken: 2,
    i_hold_place: true,
    players: [{ name: 'Nina Normal', is_owner: true, is_external: false, needs_replacement: true }],
  });

const styleOf = (node: TestInstance) => (StyleSheet.flatten(node.props.style) ?? {}) as Record<string, unknown>;
const card = (id: string) => screen.findByTestId(`offer-card-${id}`, H);
const cardNow = (id: string) => screen.getByTestId(`offer-card-${id}`, H);
const NEVER = () => new Promise<never>(() => undefined);

async function openTab() {
  await renderRouter(APP_DIR, { initialUrl: '/my-replacements' });
  await screen.findByRole('tab', { name: /^(My replacements|Moje náhrady)$/, ...H });
}

let alertSpy: jest.SpyInstance;

beforeEach(() => {
  offers.reset();
  server.rows = [];
  server.listReply = null;
  server.applyReply = null;
  mockList.mockClear();
  mockApply.mockClear();
  mockWithdraw.mockClear();
  mockLanguage.getMyLanguage.mockReset();
  mockLanguage.getMyLanguage.mockResolvedValue({ ok: true, language: 'en' });
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

/** Every text node inside `root` must be centred. */
function expectAllTextsCentred(root: TestInstance, minimum: number) {
  const texts = within(root).getAllByText(/./, H);
  expect(texts.length).toBeGreaterThanOrEqual(minimum);
  for (const node of texts) expect(styleOf(node).textAlign).toBe('center');
}

function expectNewLookButton(button: TestInstance, label: string) {
  expect(hasNoOldBlue(button)).toBe(true);
  expect(hasSolidVariantC(button)).toBe(true);
  expect(guaranteedHeight(button)).toBeGreaterThanOrEqual(44);
  const text = within(button).getByText(label, H);
  expect(styleOf(text).textAlign).toBe('center');
  expect(String(styleOf(text).color).toLowerCase()).toBe(WHITE);
}

describe('REQ-123: Show My replacements in the new look', () => {
  describe('AC-1: centred title', () => {
    it('AC-1: the title "My replacements" is horizontally centred', async () => {
      await openTab();
      const title = await screen.findByRole('header', { name: 'My replacements', ...H });
      expect(styleOf(title).textAlign).toBe('center');
    });

    it('AC-1: the Slovak title "Moje náhrady" is horizontally centred', async () => {
      mockLanguage.getMyLanguage.mockResolvedValue({ ok: true, language: 'sk' });
      await openTab();
      const title = await screen.findByRole('header', { name: 'Moje náhrady', ...H });
      expect(styleOf(title).textAlign).toBe('center');
    });
  });

  describe('AC-2: centred card texts', () => {
    it('AC-2: every text of a card is centred (team, place/court, date, time, charge, players, tags, places, apply button)', async () => {
      server.rows = [row()];
      await openTab();
      const c = within(await card('o1'));
      for (const text of [
        /^Team S\/26/,
        'Alpha Beach/3',
        'Mon 22.06.2026',
        '18:00 - 20:00',
        /12[.,]50 EUR/,
        'Olivia Owner',
        'Mia Member',
        'Zoe Extern',
        'Owner',
        '1 of 3 places taken',
      ]) {
        expect(styleOf(c.getByText(text, H)).textAlign).toBe('center');
      }
      for (const mark of c.getAllByText('Needs replacement', H)) expect(styleOf(mark).textAlign).toBe('center');
      expectAllTextsCentred(cardNow('o1'), 10);
    });

    it('AC-2: "No charge" and the "You have a place" line are centred too', async () => {
      server.rows = [row(), second()];
      await openTab();
      await card('o2');
      const c = within(cardNow('o2'));
      expect(styleOf(c.getByText('No charge', H)).textAlign).toBe('center');
      expect(styleOf(c.getByText('You have a place', H)).textAlign).toBe('center');
      expect(styleOf(c.getByText('2 of 2 places taken', H)).textAlign).toBe('center');
      expectAllTextsCentred(cardNow('o2'), 7);
    });

    it('AC-2: in Slovak every card text is centred too', async () => {
      mockLanguage.getMyLanguage.mockResolvedValue({ ok: true, language: 'sk' });
      server.rows = [row(), second()];
      await openTab();
      await card('o1');
      const c = within(cardNow('o1'));
      expect(c.getByText('Majiteľ', H)).toBeTruthy();
      expectAllTextsCentred(cardNow('o1'), 10);
      expectAllTextsCentred(cardNow('o2'), 6);
    });
  });

  describe('AC-3: no strong frame', () => {
    it('AC-3: a card has no strong blue frame and top and bottom padding below 14 points', async () => {
      server.rows = [row(), second()];
      await openTab();
      await card('o1');
      for (const id of ['o1', 'o2']) {
        const node = cardNow(id);
        expect(hasNoStrongFrame(node, OLD_BLUE)).toBe(true);
        expect(String(styleOf(node).borderColor ?? '').toLowerCase()).not.toBe(OLD_BLUE.toLowerCase());
        const { top, bottom } = verticalPadding(node);
        expect(top).toBeLessThan(14);
        expect(bottom).toBeLessThan(14);
      }
    });
  });

  describe('AC-4: new-look button', () => {
    it('AC-4: the "Apply" button uses the shared new-look colours, centred text and is at least 44 points high', async () => {
      server.rows = [row()];
      await openTab();
      await card('o1');
      const button = within(cardNow('o1')).getByRole('button', { name: 'Apply', ...H });
      expectNewLookButton(button, 'Apply');
    });

    it('AC-4: the "Take back my application" button uses the shared new-look colours too', async () => {
      server.rows = [row(), second()];
      await openTab();
      await card('o2');
      const button = within(cardNow('o2')).getByRole('button', { name: 'Take back my application', ...H });
      expectNewLookButton(button, 'Take back my application');
    });

    it('AC-4: the Slovak buttons keep their names and use the new-look colours', async () => {
      mockLanguage.getMyLanguage.mockResolvedValue({ ok: true, language: 'sk' });
      server.rows = [row(), second()];
      await openTab();
      await card('o1');
      expectNewLookButton(within(cardNow('o1')).getByRole('button', { name: 'Prihlásiť sa', ...H }), 'Prihlásiť sa');
      expectNewLookButton(
        within(cardNow('o2')).getByRole('button', { name: 'Vziať prihlášku späť', ...H }),
        'Vziať prihlášku späť',
      );
    });

    it('AC-4: the card button has the same background as the "Add Team" button of My Teams (#3A4F8F)', async () => {
      server.rows = [row()];
      await openTab();
      await card('o1');
      expect(fillOf(within(cardNow('o1')).getByRole('button', { name: 'Apply', ...H }))).toBe('#3a4f8f');
    });

    it('AC-4: while another offer is being handled the buttons are disabled and still have no old blue', async () => {
      server.rows = [row()];
      server.applyReply = NEVER;
      await openTab();
      await card('o1');
      await fireEvent.press(within(cardNow('o1')).getByRole('button', { name: 'Apply', ...H }));
      const buttons = (alertSpy.mock.calls[0][2] ?? []) as AlertButton[];
      await act(async () => {
        buttons.find((b) => b.text === 'Apply')?.onPress?.();
      });
      const busy = within(cardNow('o1')).getByRole('button', { name: 'Apply', ...H });
      expect(busy.props.accessibilityState?.disabled ?? busy.props['aria-disabled']).toBeTruthy();
      expect(hasNoOldBlue(busy)).toBe(true);
      expect(guaranteedHeight(busy)).toBeGreaterThanOrEqual(44);
    });
  });

  describe('AC-5: loading, empty and error states', () => {
    it('AC-5: the loading indicator is shown while the offers load, with its label', async () => {
      server.listReply = NEVER;
      await openTab();
      expect(await screen.findByLabelText('Loading replacement offers', H)).toBeTruthy();
      expect(screen.queryByText('No replacement offers for you right now.', H)).toBeNull();
    });

    it('AC-5: the empty text is shown and centred', async () => {
      await openTab();
      const empty = await screen.findByText('No replacement offers for you right now.', H);
      expect(styleOf(empty).textAlign).toBe('center');
    });

    it('AC-5: the Slovak empty text is centred', async () => {
      mockLanguage.getMyLanguage.mockResolvedValue({ ok: true, language: 'sk' });
      await openTab();
      const empty = await screen.findByText('Momentálne pre teba nie sú žiadne ponuky náhrad.', H);
      expect(styleOf(empty).textAlign).toBe('center');
    });

    it('AC-5: the error text is centred, "Try again" uses the new-look colours and works', async () => {
      server.listReply = async () => ({ data: null, error: { message: 'internal: secret-detail', code: 'XX000' } });
      await openTab();
      const errorText = await screen.findByText(
        'Could not load the replacement offers. Please check your connection and try again.',
        H,
      );
      expect(styleOf(errorText).textAlign).toBe('center');
      const button = screen.getByRole('button', { name: 'Try again', ...H });
      expectNewLookButton(button, 'Try again');
      expect(mockList).toHaveBeenCalledTimes(1);

      server.listReply = null;
      server.rows = [row({ offer_id: 'after-retry' })];
      await fireEvent.press(button);
      expect(await card('after-retry')).toBeTruthy();
      expect(mockList).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole('button', { name: 'Try again', ...H })).toBeNull();
    });

    it('AC-5: the Slovak error text is centred and "Skúsiť znova" uses the new-look colours', async () => {
      mockLanguage.getMyLanguage.mockResolvedValue({ ok: true, language: 'sk' });
      server.listReply = async (): Promise<never> => {
        throw new TypeError('Network request failed secret-detail');
      };
      await openTab();
      const errorText = await screen.findByText(
        'Ponuky náhrad sa nepodarilo načítať. Skontroluj pripojenie a skús to znova.',
        H,
      );
      expect(styleOf(errorText).textAlign).toBe('center');
      expectNewLookButton(screen.getByRole('button', { name: 'Skúsiť znova', ...H }), 'Skúsiť znova');
    });
  });

  describe('AC-6: Slovak', () => {
    it('AC-6: the Slovak title and card texts are shown exactly as before and are centred', async () => {
      mockLanguage.getMyLanguage.mockResolvedValue({ ok: true, language: 'sk' });
      server.rows = [row({ places_total: 3, places_taken: 1 })];
      await openTab();
      const c = within(await card('o1'));
      expect(styleOf(screen.getByRole('header', { name: 'Moje náhrady', ...H })).textAlign).toBe('center');
      expect(c.getByText('Obsadené miesta: 1 z 3', H)).toBeTruthy();
      expect(c.getByText('Po 22.06.2026', H)).toBeTruthy();
      expect(c.getAllByText('Potrebuje náhradu', H)).toHaveLength(2);
      expectAllTextsCentred(cardNow('o1'), 10);
    });
  });

  describe('AC-7: behaviour unchanged', () => {
    it('AC-7: offers appear in the order returned and the list loads again on every focus of the tab', async () => {
      server.rows = [row({ offer_id: 'a' }), row({ offer_id: 'b', place: 'Middle Place' }), row({ offer_id: 'c', place: 'Late Place' })];
      await openTab();
      await card('a');
      expect(screen.getAllByTestId(/^offer-card-/, H).map((n) => n.props.testID)).toEqual([
        'offer-card-a',
        'offer-card-b',
        'offer-card-c',
      ]);
      expect(mockList).toHaveBeenCalledTimes(1);

      await fireEvent.press(screen.getByRole('tab', { name: 'My Teams', ...H }));
      server.rows = [row({ offer_id: 'again', place: 'Again Place' })];
      await fireEvent.press(screen.getByRole('tab', { name: 'My replacements', ...H }));
      await waitFor(() => expect(mockList).toHaveBeenCalledTimes(2));
      expect(await card('again')).toBeTruthy();
    });

    it('AC-7: applying asks for confirmation and then calls apply_for_replacement_offer with the offer id', async () => {
      server.rows = [row()];
      await openTab();
      await card('o1');
      await fireEvent.press(within(cardNow('o1')).getByRole('button', { name: 'Apply', ...H }));
      expect(alertSpy).toHaveBeenCalledTimes(1);
      expect(String(alertSpy.mock.calls[0][0])).toBe('Apply for this offer?');
      expect(mockApply).not.toHaveBeenCalled();
      const buttons = (alertSpy.mock.calls[0][2] ?? []) as AlertButton[];
      await act(async () => {
        buttons.find((b) => b.text === 'Apply')?.onPress?.();
      });
      expect(mockApply).toHaveBeenCalledWith('apply_for_replacement_offer', expect.objectContaining({ p_offer: 'o1' }));
    });

    it('AC-7: a failing apply shows the same notice as before', async () => {
      server.rows = [row()];
      server.applyReply = async () => ({ data: null, error: { message: 'internal: secret-detail', code: 'XX000' } });
      await openTab();
      await card('o1');
      await fireEvent.press(within(cardNow('o1')).getByRole('button', { name: 'Apply', ...H }));
      const buttons = (alertSpy.mock.calls[0][2] ?? []) as AlertButton[];
      await act(async () => {
        buttons.find((b) => b.text === 'Apply')?.onPress?.();
      });
      expect(await screen.findByText('Could not apply. Please try again.', H)).toBeTruthy();
      expect(screen.queryByText(/secret|XX000/, H)).toBeNull();
    });

    it('AC-7: taking back calls withdraw_replacement_application with the offer id', async () => {
      server.rows = [second()];
      await openTab();
      await card('o2');
      await fireEvent.press(within(cardNow('o2')).getByRole('button', { name: 'Take back my application', ...H }));
      await waitFor(() =>
        expect(mockWithdraw).toHaveBeenCalledWith('withdraw_replacement_application', expect.objectContaining({ p_offer: 'o2' })),
      );
    });

    it('AC-7: no contact data is shown on a card', async () => {
      server.rows = [{ ...row(), email: 'leak@example.com', whatsapp: '+421900123456' } as Row];
      await openTab();
      await card('o1');
      expect(screen.queryByText(/@/, H)).toBeNull();
      expect(screen.queryByText(/\+421|whatsapp/i, H)).toBeNull();
    });

    it('AC-7: the buttons keep their accessible names and the card text can grow with the system text size', async () => {
      server.rows = [row()];
      await openTab();
      await card('o1');
      expect(within(cardNow('o1')).getByRole('button', { name: 'Apply', ...H })).toBeTruthy();
      for (const node of within(cardNow('o1')).getAllByText(/./, H)) {
        expect(node.props.allowFontScaling).not.toBe(false);
      }
      expect(rowHeight(cardNow('o1'))).toBeLessThan(1000);
    });
  });
});
