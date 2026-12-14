import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import { offers } from '../../helpers/offersMock';

// The screen must read through the database function `my_replacement_offers` (no parameters, no table access).
// Everything else (my_plays etc.) is answered by the shared REQ-80 fake.
type PlayerRow = {
  name: string;
  is_owner: boolean;
  is_external: boolean;
  needs_replacement: boolean;
  [extra: string]: unknown;
};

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
  [extra: string]: unknown;
};

type Handler = () => Promise<{ data: unknown; error: unknown }>;
let mockHandler: Handler = async () => ({ data: [], error: null });
const mockOfferRpc = jest.fn();

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => {
    const backend = require('../../helpers/offersMock').offers;
    return {
      auth: backend.client.auth,
      from: backend.from,
      rpc: (name: string, args?: Record<string, unknown>) => {
        if (name === 'my_replacement_offers') {
          mockOfferRpc(name, args);
          return mockHandler();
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
    { name: 'Nina Normal', is_owner: false, is_external: false, needs_replacement: false },
  ],
  ...over,
});

const serve = (rows: Row[]) => {
  mockHandler = async () => ({ data: rows, error: null });
};

beforeEach(() => {
  offers.reset();
  mockOfferRpc.mockClear();
  serve([]);
});

async function openTab() {
  await renderRouter(APP_DIR, { initialUrl: '/my-replacements' });
  await screen.findByRole('tab', { name: 'My replacements', ...H });
}

const card = (id: string) => screen.findByTestId(`offer-card-${id}`, H);

describe('REQ-81: Show replacement offers on My replacements for selected players', () => {
  it('AC-1: shows the offers the server returns for me (one card per offer) and calls the server function without parameters', async () => {
    serve([row({ offer_id: 'o1' }), row({ offer_id: 'o2', place: 'Bravo Court' })]);
    await openTab();
    expect(await card('o1')).toBeTruthy();
    expect(await card('o2')).toBeTruthy();
    expect(screen.getAllByTestId(/^offer-card-/, H)).toHaveLength(2);
    expect(mockOfferRpc).toHaveBeenCalledWith('my_replacement_offers', undefined);
    // read only through the function, never through table queries
    // REQ-45: only the member's own language read (profile_private) is allowed.
    expect(offers.from.mock.calls.filter(([table]) => table !== 'profile_private')).toHaveLength(0);
  });

  it('AC-3: an offer is shown only if the server returned it (the app does not add offers of its own)', async () => {
    serve([row({ offer_id: 'only-one' })]);
    await openTab();
    await card('only-one');
    expect(screen.queryByTestId('offer-card-other', H)).toBeNull();
    expect(screen.getAllByTestId(/^offer-card-/, H)).toHaveLength(1);
  });

  it('AC-4: the card shows team name (season label), location, date, start and end time and the charge', async () => {
    serve([row()]);
    await openTab();
    const c = within(await card('o1'));
    expect(c.getByText(/S\/26/, H)).toBeTruthy();
    expect(c.getByText(/Alpha Beach\/3/, H)).toBeTruthy();
    expect(c.getByText(/2026-06-22|22\W+0?6\W+2026|22\W+Jun\w*\W+2026|Jun\w*\W+22\W+2026/, H)).toBeTruthy();
    expect(c.getByText(/18:00\s*-\s*20:00/, H)).toBeTruthy();
    expect(c.getByText(/12[.,]5\d?\s*(EUR|€)/, H)).toBeTruthy();
    expect(c.queryByText(/no charge/i, H)).toBeNull();
  });

  it('AC-4: "No charge" is shown when there is no charge', async () => {
    serve([row({ charge: null })]);
    await openTab();
    const c = within(await card('o1'));
    expect(c.getByText('No charge', H)).toBeTruthy();
    expect(c.queryByText(/EUR|€/, H)).toBeNull();
  });

  it('AC-4: players are listed owner first, then in the order returned, external players by name', async () => {
    serve([row()]);
    await openTab();
    const c = within(await card('o1'));
    const rows = c.getAllByTestId(/^offer-player-o1-/, H);
    expect(rows).toHaveLength(4);
    const names = ['Olivia Owner', 'Mia Member', 'Zoe Extern', 'Nina Normal'];
    rows.forEach((r, i) => expect(within(r).getByText(names[i], H)).toBeTruthy());
  });

  it('AC-4: each player who needs a replacement carries the visible text "Needs replacement"; the others do not', async () => {
    serve([row()]);
    await openTab();
    const c = within(await card('o1'));
    const byName = (name: string) =>
      c.getAllByTestId(/^offer-player-o1-/, H).find((r) => within(r).queryByText(name, H) !== null)!;
    expect(within(byName('Mia Member')).getByText('Needs replacement', H)).toBeTruthy();
    expect(within(byName('Zoe Extern')).getByText('Needs replacement', H)).toBeTruthy();
    expect(within(byName('Olivia Owner')).queryByText('Needs replacement', H)).toBeNull();
    expect(within(byName('Nina Normal')).queryByText('Needs replacement', H)).toBeNull();
    expect(c.getAllByText('Needs replacement', H)).toHaveLength(2);
  });

  it('AC-5: offers are listed in the order the server returns them (soonest first)', async () => {
    serve([
      row({ offer_id: 'a', play_date: '2026-06-16', place: 'Early Place' }),
      row({ offer_id: 'b', play_date: '2026-06-20', place: 'Middle Place' }),
      row({ offer_id: 'c', play_date: '2026-07-01', place: 'Late Place' }),
    ]);
    await openTab();
    await card('a');
    const ids = screen.getAllByTestId(/^offer-card-/, H).map((n) => n.props.testID);
    expect(ids).toEqual(['offer-card-a', 'offer-card-b', 'offer-card-c']);
  });

  it('AC-6: no e-mail, WhatsApp or other contact data is displayed, even if the server row had such fields', async () => {
    const r = row({
      email: 'leak@example.com',
      whatsapp: '+421900123456',
      phone: '+421911000111',
      players: [
        { name: 'Olivia Owner', is_owner: true, is_external: false, needs_replacement: false, email: 'owner-leak@example.com' },
        {
          name: 'Zoe Extern',
          is_owner: false,
          is_external: true,
          needs_replacement: true,
          whatsapp: '+421900999888',
          contact: 'zoe-leak@example.com',
        },
      ],
    });
    serve([r]);
    await openTab();
    await card('o1');
    expect(screen.queryByText(/@/, H)).toBeNull();
    expect(screen.queryByText(/\+421|whatsapp/i, H)).toBeNull();
  });

  it('AC-7: while loading, a loading indicator is shown', async () => {
    mockHandler = () => new Promise(() => undefined);
    await openTab();
    expect(await screen.findByLabelText('Loading replacement offers', H)).toBeTruthy();
    expect(screen.queryByText('No replacement offers for you right now.', H)).toBeNull();
  });

  it('AC-7: with no offers the text "No replacement offers for you right now." is shown', async () => {
    serve([]);
    await openTab();
    expect(await screen.findByText('No replacement offers for you right now.', H)).toBeTruthy();
    expect(screen.queryByLabelText('Loading replacement offers', H)).toBeNull();
  });

  it.each([
    [
      'server error',
      async () => ({ data: null, error: { message: 'internal: offer-secret-detail', code: 'XX000' } }),
    ],
    [
      'network failure',
      async (): Promise<never> => {
        throw new TypeError('Network request failed secret-detail');
      },
    ],
  ] as [string, Handler][])(
    'AC-7: when loading fails (%s) a friendly message without server details and "Try again" are shown, and pressing it loads again',
    async (_name, failing) => {
      mockHandler = failing;
      await openTab();
      const button = await screen.findByRole('button', { name: 'Try again', ...H });
      expect(screen.queryByText(/secret|internal|XX000|Network request/i, H)).toBeNull();
      expect(screen.queryByText('No replacement offers for you right now.', H)).toBeNull();
      expect(mockOfferRpc).toHaveBeenCalledTimes(1);

      serve([row({ offer_id: 'after-retry' })]);
      await fireEvent.press(button);
      expect(await card('after-retry')).toBeTruthy();
      expect(mockOfferRpc).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole('button', { name: 'Try again', ...H })).toBeNull();
    },
  );

  it('AC-8: leaving the tab and opening My replacements again loads the list again', async () => {
    serve([row({ offer_id: 'first' })]);
    await openTab();
    await card('first');
    expect(mockOfferRpc).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByRole('tab', { name: 'My Teams', ...H }));
    serve([row({ offer_id: 'second', place: 'Second Place' })]);
    await fireEvent.press(screen.getByRole('tab', { name: 'My replacements', ...H }));

    await waitFor(() => expect(mockOfferRpc).toHaveBeenCalledTimes(2));
    expect(await card('second')).toBeTruthy();
    expect(screen.queryByTestId('offer-card-first', H)).toBeNull();
  });

  it('AC-8: the tab has no pull-to-refresh (REQ-82 replaces the "no apply button" part)', async () => {
    serve([row()]);
    await openTab();
    await card('o1');
    expect(screen.queryByRole('button', { name: /join|accept/i, ...H })).toBeNull();
    const refresh = screen.container.queryAll(
      (n) => /refresh/i.test(String(n.type)) || n.props?.refreshControl !== undefined,
    );
    expect(refresh).toHaveLength(0);
  });
});
