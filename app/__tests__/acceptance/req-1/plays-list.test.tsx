import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';

import {
  DAY_MS,
  createPlaysClient,
  localDateCandidates,
  localTimeCandidates,
  playRow,
} from '../../helpers/playsTestKit';
import PlaysScreen from '../../../src/components/PlaysScreen';
import HomeScreen from '../../../src/app/index';
import PlaysRoute from '../../../src/app/plays';
import { fetchUpcomingPlays } from '../../../src/services/plays';

let mockPlays = createPlaysClient();
const mockPush = jest.fn();

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => mockPlays.client,
}));

jest.mock('expo-router', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories cannot use top-level imports
  const React = require('react');
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- same reason
  const { Pressable } = require('react-native');
  const Link = ({ href, asChild, children, onPress, ...rest }: any) => {
    const press = (e: unknown) => {
      onPress?.(e);
      mockPush(href);
    };
    if (asChild) return React.cloneElement(React.Children.only(children), { onPress: press });
    return React.createElement(Pressable, { ...rest, onPress: press }, children);
  };
  const StackScreen = () => null;
  const Stack = Object.assign(() => null, { Screen: StackScreen });
  return { Link, Stack, router: { push: (href: unknown) => mockPush(href) }, useRouter: () => ({ push: mockPush }) };
});

const now = () => Date.now();
const inDays = (d: number) => new Date(now() + d * DAY_MS);

beforeAll(() => {
  // Pin a time zone with a half-hour offset, so "local time" differs visibly from UTC.
  process.env.TZ = 'Asia/Kolkata';
});

beforeEach(() => {
  mockPlays = createPlaysClient();
  mockPush.mockClear();
});

const itemTexts = (item: Parameters<typeof within>[0]) => {
  const q = within(item);
  return (needle: string) => q.queryAllByText(new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).length > 0;
};

describe('REQ-1: Show upcoming plays list reachable from home screen', () => {
  it('AC-1: each upcoming play shows date, local time, "90 min", venue and court number', async () => {
    const start = inDays(2);
    mockPlays.respondWithRows([
      playRow('a', start, { venue: 'Beach Arena', court: '3', length_minutes: 90 }),
    ]);
    await render(<PlaysScreen />);

    const item = await screen.findByTestId('play-item');
    const has = itemTexts(item);
    expect(has('Beach Arena')).toBe(true);
    expect(has('90 min')).toBe(true);
    expect(has('Court 3')).toBe(true);
    expect(localDateCandidates(start).some(has)).toBe(true);
    expect(localTimeCandidates(start).some(has)).toBe(true);
  });

  it('AC-1: the service maps a row to a Play and queries the plays table', async () => {
    const n = new Date('2030-01-01T10:00:00.000Z');
    const start = new Date(n.getTime() + 2 * DAY_MS);
    mockPlays.respondWithRows([playRow('a', start, { venue: 'Sand Club', court: '2', length_minutes: 120 })]);
    const plays = await fetchUpcomingPlays(n);
    expect(mockPlays.from).toHaveBeenCalledWith('plays');
    expect(plays).toHaveLength(1);
    expect(plays[0]).toMatchObject({ id: 'a', lengthMinutes: 120, venue: 'Sand Club', court: '2' });
    expect(plays[0].startsAt.getTime()).toBe(start.getTime());
  });

  it('AC-2: plays that already started or start more than 21 days from now are not shown', async () => {
    mockPlays.respondWithRows([
      playRow('past', inDays(-1), { venue: 'Past Place' }),
      playRow('soon', inDays(1), { venue: 'Soon Place' }),
      playRow('far', inDays(22), { venue: 'Far Place' }),
    ]);
    await render(<PlaysScreen />);

    expect(await screen.findByText(/Soon Place/)).toBeTruthy();
    expect(screen.queryByText(/Past Place/)).toBeNull();
    expect(screen.queryByText(/Far Place/)).toBeNull();
  });

  it('AC-2: the service excludes started, "now" and beyond-21-days plays, keeps the 21-day boundary', async () => {
    const n = new Date('2030-01-01T10:00:00.000Z');
    const at = (ms: number) => new Date(n.getTime() + ms);
    mockPlays.respondWithRows([
      playRow('started', at(-60_000)),
      playRow('exactly-now', at(0)),
      playRow('boundary', at(21 * DAY_MS)),
      playRow('too-far', at(21 * DAY_MS + 1000)),
      playRow('ok', at(DAY_MS)),
    ]);
    const plays = await fetchUpcomingPlays(n);
    expect(plays.map((p) => p.id)).toEqual(['ok', 'boundary']);
  });

  it('AC-3: plays are ordered by start time, earliest first', async () => {
    mockPlays.respondWithRows([
      playRow('c', inDays(10), { venue: 'Third' }),
      playRow('a', inDays(1), { venue: 'First' }),
      playRow('b', inDays(5), { venue: 'Second' }),
    ]);
    await render(<PlaysScreen />);

    const items = await screen.findAllByTestId('play-item');
    const venues = items.map((i) => (['First', 'Second', 'Third'].find((v) => itemTexts(i)(v))));
    expect(venues).toEqual(['First', 'Second', 'Third']);
  });

  it('AC-3: the service returns plays earliest first', async () => {
    const n = new Date('2030-01-01T10:00:00.000Z');
    mockPlays.respondWithRows([
      playRow('c', new Date(n.getTime() + 3 * DAY_MS)),
      playRow('a', new Date(n.getTime() + 1 * DAY_MS)),
      playRow('b', new Date(n.getTime() + 2 * DAY_MS)),
    ]);
    expect((await fetchUpcomingPlays(n)).map((p) => p.id)).toEqual(['a', 'b', 'c']);
  });

  it('AC-4: with more than 50 upcoming plays only the 50 earliest are shown', async () => {
    const n = new Date('2030-01-01T10:00:00.000Z');
    const rows = Array.from({ length: 60 }, (_, i) =>
      playRow(`p${String(i).padStart(2, '0')}`, new Date(n.getTime() + (i + 1) * 60 * 60 * 1000)),
    );
    // Deliberately shuffled input: the 50 earliest must win, not the first 50 received.
    mockPlays.respondWithRows([...rows].reverse());
    const plays = await fetchUpcomingPlays(n);
    expect(plays).toHaveLength(50);
    expect(plays[0].id).toBe('p00');
    expect(plays[49].id).toBe('p49');
  });

  it('AC-4: the screen renders at most 50 plays', async () => {
    const rows = Array.from({ length: 55 }, (_, i) =>
      playRow(`p${i}`, new Date(now() + (i + 1) * 60 * 60 * 1000), { venue: `Place ${i}` }),
    );
    mockPlays.respondWithRows(rows);
    await render(<PlaysScreen />);
    await screen.findAllByTestId('play-item');
    // FlatList virtualises, so assert that the last (55th) play is never reachable.
    expect(screen.queryByText(/Place 54\b/)).toBeNull();
    expect(screen.queryByText(/Place 50\b/)).toBeNull();
  });

  it('AC-5: a play without a court number is shown with no empty, "null" or "undefined" court text', async () => {
    mockPlays.respondWithRows([
      playRow('a', inDays(1), { venue: 'No Number Hall', court: null }),
      playRow('b', inDays(2), { venue: 'Blank Number Hall', court: '  ' }),
    ]);
    await render(<PlaysScreen />);

    const items = await screen.findAllByTestId('play-item');
    expect(items).toHaveLength(2);
    for (const item of items) {
      const has = itemTexts(item);
      expect(has('90 min')).toBe(true);
      expect(has('null')).toBe(false);
      expect(has('undefined')).toBe(false);
      expect(has('Court')).toBe(false);
    }
    expect(screen.getByText(/No Court Hall/)).toBeTruthy();
  });

  it('AC-6: with no upcoming plays the text "No plays planned yet." is displayed', async () => {
    mockPlays.respondWithRows([]);
    await render(<PlaysScreen />);

    expect(await screen.findByText('No plays planned yet.')).toBeTruthy();
    expect(screen.queryByTestId('play-item')).toBeNull();
    expect(screen.queryByText(/Could not load your plays/)).toBeNull();
  });

  it('AC-6: plays that are all outside the window also give the empty text', async () => {
    mockPlays.respondWithRows([playRow('past', inDays(-3)), playRow('far', inDays(40))]);
    await render(<PlaysScreen />);
    expect(await screen.findByText('No plays planned yet.')).toBeTruthy();
  });

  it('AC-7: a failed load shows "Could not load your plays" and "Try again"; retry success shows the plays', async () => {
    mockPlays.respondWithError();
    mockPlays.respondWithRows([playRow('a', inDays(1), { venue: 'Recovered Place' })]);
    await render(<PlaysScreen />);

    expect(await screen.findByText(/Could not load your plays/)).toBeTruthy();
    expect(screen.queryByText('No plays planned yet.')).toBeNull();
    const retry = screen.getByRole('button', { name: 'Try again' });

    await fireEvent.press(retry);

    expect(await screen.findByText(/Recovered Place/)).toBeTruthy();
    expect(screen.queryByText(/Could not load your plays/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('AC-7: a network failure (rejected request) is treated the same way', async () => {
    mockPlays.respondWithNetworkFailure();
    await render(<PlaysScreen />);
    expect(await screen.findByText(/Could not load your plays/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('AC-7: if the retry fails again the error and "Try again" stay visible', async () => {
    mockPlays.respondWithError();
    mockPlays.respondWithNetworkFailure();
    await render(<PlaysScreen />);
    await screen.findByText(/Could not load your plays/);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(mockPlays.from).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(/Could not load your plays/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('AC-7: the service throws when Supabase returns an error', async () => {
    mockPlays.respondWithError();
    await expect(fetchUpcomingPlays(new Date())).rejects.toBeTruthy();
  });

  it('AC-8: while loading a loading indicator is shown instead of list, empty text and error text', async () => {
    mockPlays.respondWithPending();
    await render(<PlaysScreen />);

    expect(screen.getByLabelText('Loading plays')).toBeTruthy();
    expect(screen.queryByTestId('play-item')).toBeNull();
    expect(screen.queryByText('No plays planned yet.')).toBeNull();
    expect(screen.queryByText(/Could not load your plays/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('AC-8: the loading indicator disappears once plays are loaded', async () => {
    mockPlays.respondWithRows([playRow('a', inDays(1))]);
    await render(<PlaysScreen />);
    await screen.findByTestId('play-item');
    expect(screen.queryByLabelText('Loading plays')).toBeNull();
  });

  it('AC-9: pressing the plays entry on the home screen opens the plays list', async () => {
    await render(<HomeScreen />);

    const entry =
      screen.queryByRole('link', { name: 'Upcoming plays' }) ??
      screen.getByRole('button', { name: 'Upcoming plays' });
    await fireEvent.press(entry);

    expect(mockPush).toHaveBeenCalledTimes(1);
    const target = mockPush.mock.calls[0][0];
    expect(typeof target === 'string' ? target : target.pathname).toBe('/plays');
  });

  it('AC-9: the /plays route renders the plays list', async () => {
    mockPlays.respondWithPending();
    await render(<PlaysRoute />);
    expect(screen.getByLabelText('Loading plays')).toBeTruthy();
  });

  it('AC-10: the plays list offers no control to add, edit or delete a play', async () => {
    mockPlays.respondWithRows([playRow('a', inDays(1)), playRow('b', inDays(2))]);
    await render(<PlaysScreen />);
    await screen.findAllByTestId('play-item');

    const forbidden = /\b(add|new|create|edit|change|update|delete|remove|cancel)\b/i;
    for (const role of ['button', 'link', 'menuitem', 'imagebutton'] as const) {
      for (const el of screen.queryAllByRole(role)) {
        expect(String(el.props.accessibilityLabel ?? '')).not.toMatch(forbidden);
      }
    }
    expect(screen.queryByText(forbidden)).toBeNull();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });
});
