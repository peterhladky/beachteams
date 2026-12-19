import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { shiftMonth } from '../lib/calendarGrid';
import { listPlays, type Play } from '../services/plays';

export type PlayCalendarState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; plays: Play[] };

/**
 * Shown month (initially the current one), the selected day (`YYYY-MM-DD`, null until chosen)
 * and the plays of the shown month; reloads on focus, month change and retry.
 * Selecting a day always makes the shown month contain it.
 */
export function usePlayCalendar() {
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  });
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [state, setState] = useState<PlayCalendarState>({ status: 'loading' });
  const shown = useRef(month);
  const latest = useRef(0);
  const stale = useRef(false);

  const load = useCallback(async () => {
    const request = ++latest.current;
    stale.current = false;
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

  const showMonth = useCallback(
    (year: number, m: number) => {
      shown.current = { year, month: m };
      setMonth(shown.current);
      setState({ status: 'loading' });
      void load();
    },
    [load],
  );

  const move = useCallback(
    (delta: number) => {
      const next = shiftMonth(shown.current.year, shown.current.month, delta);
      showMonth(next.year, next.month);
    },
    [showMonth],
  );

  const selectDate = useCallback(
    (date: string) => {
      setSelectedDate(date);
      const [y, m] = date.split('-').map(Number);
      if (y !== shown.current.year || m !== shown.current.month) showMonth(y, m);
    },
    [showMonth],
  );

  // The Day tab agenda scrolled to another month: show it here without loading until the Month tab is shown.
  const showMonthOf = useCallback((date: string) => {
    const [y, m] = date.split('-').map(Number);
    if (y === shown.current.year && m === shown.current.month) return;
    shown.current = { year: y, month: m };
    setMonth(shown.current);
    setState({ status: 'loading' });
    latest.current += 1; // ignore a late answer for the month we left
    stale.current = true;
  }, []);

  const loadIfStale = useCallback(() => {
    if (stale.current) void load();
  }, [load]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    void load();
  }, [load]);

  return {
    month,
    state,
    selectedDate,
    retry,
    previous: () => move(-1),
    next: () => move(1),
    selectDate,
    showMonthOf,
    loadIfStale,
  };
}
