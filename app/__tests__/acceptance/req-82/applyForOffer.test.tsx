import { Alert, type AlertButton } from 'react-native';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import { offers } from '../../helpers/offersMock';

// Fake server for the three database functions of docs/design/REQ-82.md:
//   my_replacement_offers()                          -> rows incl. places_total, places_taken, i_hold_place
//   apply_for_replacement_offer({ p_offer })         -> 'applied' | 'full'
//   withdraw_replacement_application({ p_offer })    -> void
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
  [extra: string]: unknown;
};

type Reply = () => Promise<{ data: unknown; error: unknown }>;

const server = {
  rows: [] as Row[],
  /** What the server answers to the next apply / withdraw call; default: succeed and change `rows`. */
  applyReply: null as Reply | null,
  withdrawReply: null as Reply | null,
};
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
          return Promise.resolve({ data: JSON.parse(JSON.stringify(server.rows)), error: null });
        }
        if (name === 'apply_for_replacement_offer') {
          mockApply(name, args);
          if (server.applyReply) return server.applyReply();
          const r = server.rows.find((x) => x.offer_id === args?.p_offer);
          if (r) {
            r.places_taken += 1;
            r.i_hold_place = true;
          }
          return Promise.resolve({ data: 'applied', error: null });
        }
        if (name === 'withdraw_replacement_application') {
          mockWithdraw(name, args);
          if (server.withdrawReply) return server.withdrawReply();
          const r = server.rows.find((x) => x.offer_id === args?.p_offer);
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

const APP_DIR = './src/app';
const H = { hidden: true } as const;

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

beforeEach(() => {
  offers.reset();
  server.rows = [];
  server.applyReply = null;
  server.withdrawReply = null;
  mockList.mockClear();
  mockApply.mockClear();
  mockWithdraw.mockClear();
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function openTab() {
  await renderRouter(APP_DIR, { initialUrl: '/my-replacements' });
  await screen.findByRole('tab', { name: 'My replacements', ...H });
}

const card = (id: string) => screen.findByTestId(`offer-card-${id}`, H);
const cardNow = (id: string) => within(screen.getByTestId(`offer-card-${id}`, H));
const applyButton = (id: string) => cardNow(id).queryByRole('button', { name: 'Apply', ...H });
const takeBackButton = (id: string) =>
  cardNow(id).queryByRole('button', { name: 'Take back my application', ...H });

function lastAlert() {
  const [title, message, buttons] = alertSpy.mock.calls[alertSpy.mock.calls.length - 1];
  return {
    text: `${title ?? ''} ${message ?? ''}`,
    buttons: (buttons ?? []) as AlertButton[],
  };
}

async function pressAlert(label: string) {
  const b = lastAlert().buttons.find((x) => x.text === label);
  await act(async () => {
    b?.onPress?.();
  });
}

async function tapApply(id: string) {
  await fireEvent.press(applyButton(id)!);
}

describe('REQ-82: Apply for a replacement offer, first come first served', () => {
  it('AC-1: a card with K of N places taken and no place held shows "K of N places taken" and an "Apply" button', async () => {
    server.rows = [row({ offer_id: 'o1', places_total: 3, places_taken: 1 })];
    await openTab();
    await card('o1');
    expect(cardNow('o1').getByText('1 of 3 places taken', H)).toBeTruthy();
    expect(applyButton('o1')).toBeTruthy();
    expect(takeBackButton('o1')).toBeNull();
    expect(cardNow('o1').queryByText('You have a place', H)).toBeNull();
  });

  it('AC-1: the count is shown per card (two offers with different counts)', async () => {
    server.rows = [
      row({ offer_id: 'a', places_total: 2, places_taken: 0, place: 'Alpha Beach' }),
      row({ offer_id: 'b', places_total: 4, places_taken: 3, place: 'Bravo Court' }),
    ];
    await openTab();
    await card('b');
    expect(cardNow('a').getByText('0 of 2 places taken', H)).toBeTruthy();
    expect(cardNow('b').getByText('3 of 4 places taken', H)).toBeTruthy();
  });

  it('AC-1: a full offer without my place gets no "Apply" button (K < N is required)', async () => {
    server.rows = [row({ offer_id: 'o1', places_total: 2, places_taken: 2, i_hold_place: false })];
    await openTab();
    await card('o1');
    expect(cardNow('o1').getByText('2 of 2 places taken', H)).toBeTruthy();
    expect(applyButton('o1')).toBeNull();
    expect(takeBackButton('o1')).toBeNull();
  });

  it('AC-2: tapping "Apply" asks "Apply for this offer?" with the charge amount and the buttons "Apply" and "Cancel", and saves nothing yet', async () => {
    server.rows = [row({ offer_id: 'o1', charge: 12.5 })];
    await openTab();
    await card('o1');
    await tapApply('o1');
    expect(alertSpy).toHaveBeenCalledTimes(1);
    const a = lastAlert();
    expect(a.text).toMatch(/Apply for this offer\?/);
    expect(a.text).toMatch(/Charge:\s*12[.,]5\d?\s*(EUR|€)/);
    expect(a.text).not.toMatch(/No charge/);
    expect(a.buttons.map((b) => b.text).sort()).toEqual(['Apply', 'Cancel']);
    expect(mockApply).not.toHaveBeenCalled();
  });

  it('AC-2: an offer without charge asks "Charge: No charge"', async () => {
    server.rows = [row({ offer_id: 'o1', charge: null })];
    await openTab();
    await card('o1');
    await tapApply('o1');
    const a = lastAlert();
    expect(a.text).toMatch(/Apply for this offer\?/);
    expect(a.text).toMatch(/Charge:\s*No charge/);
    expect(a.text).not.toMatch(/EUR|€/);
    expect(mockApply).not.toHaveBeenCalled();
  });

  it('AC-2: "Cancel" closes the confirmation and changes nothing', async () => {
    server.rows = [row({ offer_id: 'o1', places_total: 2, places_taken: 1 })];
    await openTab();
    await card('o1');
    await tapApply('o1');
    await pressAlert('Cancel');
    expect(mockApply).not.toHaveBeenCalled();
    expect(mockList).toHaveBeenCalledTimes(1);
    expect(cardNow('o1').getByText('1 of 2 places taken', H)).toBeTruthy();
    expect(applyButton('o1')).toBeTruthy();
  });

  it('AC-3: confirming applies for that offer once; the card shows "You have a place" and "Take back my application" instead of "Apply", count plus one', async () => {
    server.rows = [
      row({ offer_id: 'o1', places_total: 3, places_taken: 1 }),
      row({ offer_id: 'o2', places_total: 2, places_taken: 0, place: 'Bravo Court' }),
    ];
    await openTab();
    await card('o1');
    await tapApply('o1');
    await pressAlert('Apply');
    await waitFor(() => expect(cardNow('o1').queryByText('You have a place', H)).toBeTruthy());
    expect(mockApply).toHaveBeenCalledTimes(1);
    expect(mockApply).toHaveBeenCalledWith('apply_for_replacement_offer', { p_offer: 'o1' });
    expect(cardNow('o1').getByText('2 of 3 places taken', H)).toBeTruthy();
    expect(takeBackButton('o1')).toBeTruthy();
    expect(applyButton('o1')).toBeNull();
    // the other offer is untouched
    expect(cardNow('o2').getByText('0 of 2 places taken', H)).toBeTruthy();
    expect(applyButton('o2')).toBeTruthy();
    // the numbers come from a fresh server answer
    expect(mockList.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('AC-4: when the server says the offer is already full, a friendly message is shown, no place is held and the list reloads (offer disappears)', async () => {
    server.rows = [row({ offer_id: 'o1', places_total: 1, places_taken: 0 }), row({ offer_id: 'o2', place: 'Bravo Court' })];
    server.applyReply = async () => {
      // someone else took the last place meanwhile: the offer is full and no longer listed for me
      server.rows = server.rows.filter((r) => r.offer_id !== 'o1');
      return { data: 'full', error: null };
    };
    await openTab();
    await card('o1');
    await tapApply('o1');
    await pressAlert('Apply');
    expect(await screen.findByText('This offer is already full.', H)).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('offer-card-o1', H)).toBeNull());
    expect(mockList.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(screen.getByTestId('offer-card-o2', H)).toBeTruthy();
    expect(screen.queryByText('You have a place', H)).toBeNull();
    expect(screen.queryByText(/secret|internal|XX000/i, H)).toBeNull();
  });

  it('AC-5: a full offer in which I hold a place is shown with "You have a place" and "Take back my application"; an offer with a free place stays shown with "Apply"', async () => {
    server.rows = [
      row({ offer_id: 'full-mine', places_total: 2, places_taken: 2, i_hold_place: true, place: 'Alpha Beach' }),
      row({ offer_id: 'free', places_total: 2, places_taken: 1, i_hold_place: false, place: 'Bravo Court' }),
    ];
    await openTab();
    await card('free');
    expect(cardNow('full-mine').getByText('2 of 2 places taken', H)).toBeTruthy();
    expect(cardNow('full-mine').getByText('You have a place', H)).toBeTruthy();
    expect(takeBackButton('full-mine')).toBeTruthy();
    expect(applyButton('full-mine')).toBeNull();
    expect(applyButton('free')).toBeTruthy();
    expect(screen.getAllByTestId(/^offer-card-/, H)).toHaveLength(2);
  });

  it('AC-6: "Take back my application" frees my place: the card shows "Apply" again with the count decreased by one; I may apply again', async () => {
    server.rows = [row({ offer_id: 'o1', places_total: 2, places_taken: 2, i_hold_place: true })];
    await openTab();
    await card('o1');
    await fireEvent.press(takeBackButton('o1')!);
    await waitFor(() => expect(applyButton('o1')).toBeTruthy());
    expect(mockWithdraw).toHaveBeenCalledTimes(1);
    expect(mockWithdraw).toHaveBeenCalledWith('withdraw_replacement_application', { p_offer: 'o1' });
    expect(cardNow('o1').getByText('1 of 2 places taken', H)).toBeTruthy();
    expect(cardNow('o1').queryByText('You have a place', H)).toBeNull();
    expect(takeBackButton('o1')).toBeNull();
    expect(mockList.mock.calls.length).toBeGreaterThanOrEqual(2);

    // apply again, as a new applicant
    await tapApply('o1');
    await pressAlert('Apply');
    await waitFor(() => expect(cardNow('o1').queryByText('You have a place', H)).toBeTruthy());
    expect(mockApply).toHaveBeenCalledTimes(1);
    expect(cardNow('o1').getByText('2 of 2 places taken', H)).toBeTruthy();
  });

  it.each([
    ['server error', async () => ({ data: null, error: { message: 'internal: offer-secret-detail', code: 'XX000' } })],
    [
      'network failure',
      async (): Promise<never> => {
        throw new TypeError('Network request failed secret-detail');
      },
    ],
  ] as [string, Reply][])(
    'AC-7: when applying fails (%s) a friendly message without server details is shown, the card keeps its state and I can try again',
    async (_name, failing) => {
      server.rows = [row({ offer_id: 'o1', places_total: 2, places_taken: 1 })];
      server.applyReply = failing;
      await openTab();
      await card('o1');
      await tapApply('o1');
      await pressAlert('Apply');
      expect(await screen.findByText('Could not apply. Please try again.', H)).toBeTruthy();
      expect(screen.queryByText(/secret|internal|XX000|Network request|TypeError/i, H)).toBeNull();
      expect(cardNow('o1').getByText('1 of 2 places taken', H)).toBeTruthy();
      expect(applyButton('o1')).toBeTruthy();
      expect(cardNow('o1').queryByText('You have a place', H)).toBeNull();

      // try again
      server.applyReply = null;
      await tapApply('o1');
      await pressAlert('Apply');
      await waitFor(() => expect(cardNow('o1').queryByText('You have a place', H)).toBeTruthy());
      expect(cardNow('o1').getByText('2 of 2 places taken', H)).toBeTruthy();
      expect(mockApply).toHaveBeenCalledTimes(2);
    },
  );

  it.each([
    ['server error', async () => ({ data: null, error: { message: 'internal: offer-secret-detail', code: 'XX000' } })],
    [
      'network failure',
      async (): Promise<never> => {
        throw new TypeError('Network request failed secret-detail');
      },
    ],
  ] as [string, Reply][])(
    'AC-7: when taking back fails (%s) a friendly message without server details is shown, the card keeps its state and I can try again',
    async (_name, failing) => {
      server.rows = [row({ offer_id: 'o1', places_total: 2, places_taken: 2, i_hold_place: true })];
      server.withdrawReply = failing;
      await openTab();
      await card('o1');
      await fireEvent.press(takeBackButton('o1')!);
      expect(await screen.findByText('Could not take back your application. Please try again.', H)).toBeTruthy();
      expect(screen.queryByText(/secret|internal|XX000|Network request|TypeError/i, H)).toBeNull();
      expect(cardNow('o1').getByText('You have a place', H)).toBeTruthy();
      expect(cardNow('o1').getByText('2 of 2 places taken', H)).toBeTruthy();
      expect(takeBackButton('o1')).toBeTruthy();

      server.withdrawReply = null;
      await fireEvent.press(takeBackButton('o1')!);
      await waitFor(() => expect(applyButton('o1')).toBeTruthy());
      expect(cardNow('o1').getByText('1 of 2 places taken', H)).toBeTruthy();
      expect(mockWithdraw).toHaveBeenCalledTimes(2);
    },
  );

  it('AC-7: while applying is running, pressing again does not send a second request', async () => {
    server.rows = [row({ offer_id: 'o1' })];
    server.applyReply = () => new Promise(() => undefined); // never answers
    await openTab();
    await card('o1');
    await tapApply('o1');
    await pressAlert('Apply');
    expect(mockApply).toHaveBeenCalledTimes(1);

    const again = applyButton('o1');
    if (again) {
      await fireEvent.press(again);
      if (alertSpy.mock.calls.length > 1) await pressAlert('Apply');
    }
    expect(mockApply).toHaveBeenCalledTimes(1);
  });

  it('AC-7: while taking back is running, pressing again does not send a second request', async () => {
    server.rows = [row({ offer_id: 'o1', places_total: 2, places_taken: 1, i_hold_place: true })];
    server.withdrawReply = () => new Promise(() => undefined); // never answers
    await openTab();
    await card('o1');
    await fireEvent.press(takeBackButton('o1')!);
    expect(mockWithdraw).toHaveBeenCalledTimes(1);
    const again = takeBackButton('o1');
    if (again) await fireEvent.press(again);
    expect(mockWithdraw).toHaveBeenCalledTimes(1);
  });

  it('AC-8: cards show only how many places are taken, never who applied, even if the server row carried such fields', async () => {
    server.rows = [
      row({
        offer_id: 'o1',
        places_total: 2,
        places_taken: 1,
        i_hold_place: false,
        applicants: [{ user_id: 'u-9', username: 'SecretApplicant' }],
        applicant_names: ['SecretApplicant'],
        holder: 'SecretApplicant',
      }),
      row({ offer_id: 'o2', places_total: 2, places_taken: 1, i_hold_place: true, place: 'Bravo Court' }),
    ];
    await openTab();
    await card('o2');
    expect(screen.queryByText(/SecretApplicant|u-9/, H)).toBeNull();
    expect(cardNow('o1').getByText('1 of 2 places taken', H)).toBeTruthy();
    // my own place is only shown as "You have a place"
    expect(cardNow('o2').getByText('You have a place', H)).toBeTruthy();
    expect(cardNow('o1').queryByText('You have a place', H)).toBeNull();
  });
});
