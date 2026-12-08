import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { shiftMonth } from '../lib/calendarGrid';
import { listPlays, type Play } from '../services/plays';

export type PlayCalendarState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; plays: Play[] };

/** Shown month (initially the current one) and its plays; reloads on focus, month change and retry. */
export function usePlayCalendar() {
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  });
  const [state, setState] = useState<PlayCalendarState>({ status: 'loading' });
  const shown = useRef(month);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    const { year, month: m } = shown.current;
    const result = await listPlays(year, m);
    if (request !== latest.current) return; // a newer load is running
    setState(result.ok ? { status: 'ready', plays: result.plays } : { status: 'error' });
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => {
        latest.current += 1; // ignore a late answer after leaving the screen
      };
    }, [load]),
  );

  const move = useCallback(
    (delta: number) => {
      shown.current = { ...shiftMonth(shown.current.year, shown.current.month, delta) };
      setMonth(shown.current);
      setState({ status: 'loading' });
      void load();
    },
    [load],
  );

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    void load();
  }, [load]);

  return { month, state, retry, previous: () => move(-1), next: () => move(1) };
}
