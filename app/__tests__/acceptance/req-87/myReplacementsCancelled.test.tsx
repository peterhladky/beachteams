import { renderRouter, screen, within } from 'expo-router/testing-library';

import { offers } from '../../helpers/offersMock';

// Fake server for `my_replacement_offers()` (docs/design/REQ-87.md): rows now carry `cancelled` and `cancel_note`.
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
  cancelled: boolean;
  cancel_note: string | null;
  players: { name: string; is_owner: boolean; is_external: boolean; needs_replacement: boolean }[];
};

const server = { rows: [] as Row[] };

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => {
    const backend = require('../../helpers/offersMock').offers;
    return {
      auth: backend.client.auth,
      from: backend.from,
      rpc: (name: string, args?: Record<string, unknown>) => {
        if (name === 'my_replacement_offers') {
          return Promise.resolve({ data: JSON.parse(JSON.stringify(server.rows)), error: null });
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
  places_taken: 1,
  i_hold_place: true,
  cancelled: false,
  cancel_note: null,
  players: [
    { name: 'Olivia Owner', is_owner: true, is_external: false, needs_replacement: false },
    { name: 'Mia Member', is_owner: false, is_external: false, needs_replacement: true },
  ],
  ...over,
});

beforeEach(() => {
  offers.reset();
  server.rows = [];
});

async function openTab() {
  await renderRouter(APP_DIR, { initialUrl: '/my-replacements' });
  await screen.findByRole('tab', { name: 'My replacements', ...H });
}

const card = (id: string) => screen.findByTestId(`offer-card-${id}`, H);
const cardNow = (id: string) => within(screen.getByTestId(`offer-card-${id}`, H));

type TreeNode = { children?: (TreeNode | string)[] | null };
function texts(root: unknown): string[] {
  const out: string[] = [];
  const walk = (n: TreeNode | string | null | undefined | (TreeNode | string)[]): void => {
    if (n == null) return;
    if (Array.isArray(n)) return n.forEach(walk);
    if (typeof n === 'string') {
      out.push(n);
      return;
    }
    (n.children ?? []).forEach(walk);
  };
  walk(root as TreeNode);
  return out;
}

/** Hex colour "#rrggbb" that is clearly red. */
const isRed = (value: unknown): boolean => {
  if (typeof value !== 'string') return false;
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value);
  if (!m) return false;
  const [r, g, b] = [m[1], m[2], m[3]].map((h) => parseInt(h, 16));
  return r >= 150 && g <= 90 && b <= 110;
};

type StyleProps = { style?: unknown };
const flat = (node: { props: StyleProps }): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  const add = (s: unknown): void => {
    if (Array.isArray(s)) s.forEach(add);
    else if (s && typeof s === 'object') Object.assign(out, s);
  };
  add(node.props.style);
  return out;
};

describe('REQ-87: Cancel a replacement offer with an optional note (My replacements)', () => {
  it('AC-5: a cancelled offer I hold a place in is shown with the text "Cancelled" and no Apply / Take back button', async () => {
    server.rows = [row({ offer_id: 'o1', cancelled: true, cancel_note: null, i_hold_place: true })];
    await openTab();
    await card('o1');
    expect(cardNow('o1').getByText('Cancelled', H)).toBeTruthy();
    expect(cardNow('o1').queryByRole('button', { name: 'Apply', ...H })).toBeNull();
    expect(cardNow('o1').queryByRole('button', { name: 'Take back my application', ...H })).toBeNull();
    expect(cardNow('o1').queryAllByRole('button', H)).toHaveLength(0);
    expect(cardNow('o1').queryByText(/places taken/i, H)).toBeNull();
    expect(cardNow('o1').getByText('Olivia Owner', H)).toBeTruthy(); // the offer itself is still described
  });

  it('AC-5: the note is an extra line under "Cancelled"', async () => {
    server.rows = [row({ offer_id: 'o1', cancelled: true, cancel_note: 'Rain is forecast, sorry!' })];
    await openTab();
    await card('o1');
    expect(cardNow('o1').getByText('Rain is forecast, sorry!', H)).toBeTruthy();
    const all = texts(screen.toJSON());
    const at = all.indexOf('Cancelled');
    expect(at).toBeGreaterThanOrEqual(0);
    expect(all.indexOf('Rain is forecast, sorry!')).toBeGreaterThan(at);
  });

  it('AC-5: without a note there is no note line', async () => {
    server.rows = [row({ offer_id: 'o1', cancelled: true, cancel_note: null })];
    await openTab();
    await card('o1');
    expect(cardNow('o1').getByText('Cancelled', H)).toBeTruthy();
    expect(screen.queryByText(/^(null|undefined)$/, H)).toBeNull();
  });

  it('AC-5: the cancelled offer is shown in red (the card border or the text is red)', async () => {
    server.rows = [row({ offer_id: 'o1', cancelled: true, cancel_note: 'Sorry' })];
    await openTab();
    const c = await card('o1');
    const word = cardNow('o1').getByText('Cancelled', H);
    const styles = [flat(c), flat(word)];
    const red = styles.some((s) => isRed(s.borderColor) || isRed(s.color) || isRed(s.backgroundColor));
    expect(red).toBe(true);
  });

  it('AC-5: an offer that is not cancelled is not marked and keeps its buttons', async () => {
    server.rows = [
      row({ offer_id: 'open', i_hold_place: false, places_total: 2, places_taken: 0, place: 'Bravo Court' }),
      row({ offer_id: 'gone', cancelled: true, cancel_note: 'Sorry' }),
    ];
    await openTab();
    await card('gone');
    expect(cardNow('open').queryByText('Cancelled', H)).toBeNull();
    expect(cardNow('open').getByRole('button', { name: 'Apply', ...H })).toBeTruthy();
    expect(cardNow('gone').getByText('Cancelled', H)).toBeTruthy();
  });

  it('AC-6: only the offers the server returns are shown (a cancelled offer without my place is simply not returned)', async () => {
    // The server returned my cancelled offer and an open one; the cancelled offer of the other recipient is not in the list.
    server.rows = [
      row({ offer_id: 'open', i_hold_place: false, places_taken: 0, place: 'Bravo Court' }),
      row({ offer_id: 'mine', cancelled: true, cancel_note: 'Sorry' }),
    ];
    await openTab();
    await card('mine');
    expect(screen.getAllByTestId(/^offer-card-/, H)).toHaveLength(2);
    expect(screen.queryByTestId('offer-card-theirs', H)).toBeNull();
    expect(screen.getAllByText('Cancelled', H)).toHaveLength(1);
  });
});
