/**
 * Shared test helpers for the Play calendar Day tab agenda (REQ-132).
 * The agenda is a FlatList with testID "agenda-list" whose `data` items each have a `date` (YYYY-MM-DD).
 * In jest a list renders only its first few rows, so month loading is checked on `data`.
 */
import { act, fireEvent, screen, within } from 'expo-router/testing-library';

export const H = { hidden: true } as const;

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

export function setToday(iso: string) {
  jest.useFakeTimers({ now: new Date(`${iso}T12:00:00`), doNotFake: [...REAL_TIMERS_KEPT] });
}

export const tab = (name: string) => screen.getByRole('tab', { name, ...H });
export const isSelected = (name: string) => tab(name).props.accessibilityState?.selected === true;

export const dayView = () => screen.getByTestId('day-view', H);
export const agendaList = () => screen.getByTestId('agenda-list', H);
export const agendaTitle = () => String(screen.getByTestId('agenda-title', H).props.children);
export const monthTitle = () => String(screen.getByTestId('month-title', H).props.children);
export const heading = (date: string) => screen.getByTestId(`agenda-heading-${date}`, H);
export const agendaDay = (date: string) => within(screen.getByTestId(`agenda-day-${date}`, H));

export function textOf(node: Parameters<typeof within>[0]): string {
  return within(node)
    .queryAllByText(/./, H)
    .map((n) => [n.props.children].flat().join(''))
    .join(' | ');
}

/** Dates (YYYY-MM-DD) of the days the agenda holds, in list order. */
export function loadedDates(): string[] {
  const data = agendaList().props.data as { date: string }[];
  return data.map((d) => d.date);
}

export function isConsecutive(dates: string[]): boolean {
  for (let i = 1; i < dates.length; i++) {
    const prev = new Date(`${dates[i - 1]}T00:00:00Z`).getTime();
    const cur = new Date(`${dates[i]}T00:00:00Z`).getTime();
    if (cur - prev !== 24 * 60 * 60 * 1000) return false;
  }
  return true;
}

export async function reachEnd() {
  await fireEvent(agendaList(), 'endReached', { distanceFromEnd: 0 });
}
export async function reachStart() {
  await fireEvent(agendaList(), 'startReached', { distanceFromStart: 0 });
}

/** Tells the agenda that `date` is now the day at the top (what scrolling does). */
export async function scrollTopTo(date: string) {
  const list = agendaList();
  const pairs = list.props.viewabilityConfigCallbackPairs as
    | { onViewableItemsChanged: (info: unknown) => void }[]
    | undefined;
  const handler = (list.props.onViewableItemsChanged ?? pairs?.[0]?.onViewableItemsChanged) as
    | ((info: unknown) => void)
    | undefined;
  if (!handler) throw new Error('The agenda list has no onViewableItemsChanged handler');
  const data = list.props.data as { date: string }[];
  const index = Math.max(
    0,
    data.findIndex((d) => d.date === date),
  );
  const viewable = { item: data[index] ?? { date }, key: date, index, isViewable: true };
  await act(async () => {
    handler({ viewableItems: [viewable], changed: [viewable] });
  });
}
