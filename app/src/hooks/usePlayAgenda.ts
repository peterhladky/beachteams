import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { daysOfMonth, shiftMonth, sortPlays } from '../lib/calendarGrid';
import { listPlays, type Play } from '../services/plays';

export type AgendaDay = { date: string; plays: Play[] };
export type AgendaDirection = 'initial' | 'earlier' | 'later';

type MonthId = { year: number; month: number };
type Loaded = { first: MonthId; last: MonthId; plays: Play[] };

/**
 * The days of the Play calendar Day tab as one date-ordered list. It starts with the month of
 * `startDate` (`YYYY-MM-DD`) and adds the earlier or later month on request, one month at a time.
 * `seed` are already loaded plays of the start month (saves one request).
 * A failed month keeps the loaded days and waits for `retry`.
 */
export function usePlayAgenda(startDate: string, seed: Play[] | null = null) {
  const [start] = useState<MonthId>(() => {
    const [year, month] = startDate.split('-').map(Number);
    return { year, month };
  });
  const [loaded, setLoaded] = useState<Loaded | null>(() => (seed ? { first: start, last: start, plays: seed } : null));
  const [loading, setLoading] = useState<AgendaDirection | null>(seed ? null : 'initial');
  const [error, setError] = useState<AgendaDirection | null>(null);
  const [topDate, setTopDate] = useState(startDate);

  const loadedRef = useRef(loaded);
  const busy = useRef(false);
  const errorRef = useRef<AgendaDirection | null>(null);
  const mounted = useRef(true);

  const run = useCallback(
    async (direction: AgendaDirection) => {
      if (busy.current) return;
      const current = loadedRef.current;
      let target: MonthId;
      if (direction === 'initial') {
        target = start;
      } else {
        if (!current) return;
        target =
          direction === 'later'
            ? shiftMonth(current.last.year, current.last.month, 1)
            : shiftMonth(current.first.year, current.first.month, -1);
      }
      busy.current = true;
      errorRef.current = null;
      setError(null);
      setLoading(direction);
      const result = await listPlays(target.year, target.month);
      busy.current = false;
      if (!mounted.current) return;
      setLoading(null);
      if (!result.ok) {
        errorRef.current = direction;
        setError(direction);
        return;
      }
      const next: Loaded = !current
        ? { first: target, last: target, plays: result.plays }
        : direction === 'later'
          ? { ...current, last: target, plays: [...current.plays, ...result.plays] }
          : { ...current, first: target, plays: [...result.plays, ...current.plays] };
      loadedRef.current = next;
      setLoaded(next);
    },
    [start],
  );

  useEffect(() => {
    mounted.current = true;
    if (!loadedRef.current) void run('initial');
    return () => {
      mounted.current = false;
    };
  }, [run]);

  const loadLater = useCallback(() => {
    if (!errorRef.current) void run('later');
  }, [run]);

  const loadEarlier = useCallback(() => {
    if (!errorRef.current) void run('earlier');
  }, [run]);

  const retry = useCallback(() => {
    const direction = errorRef.current;
    if (!direction) return;
    errorRef.current = null;
    void run(direction);
  }, [run]);

  const days = useMemo<AgendaDay[]>(() => {
    if (!loaded) return [];
    const byDate = new Map<string, Play[]>();
    for (const play of loaded.plays) byDate.set(play.date, [...(byDate.get(play.date) ?? []), play]);
    const result: AgendaDay[] = [];
    let m = loaded.first;
    for (;;) {
      for (const date of daysOfMonth(m.year, m.month)) {
        result.push({ date, plays: sortPlays(byDate.get(date) ?? []) });
      }
      if (m.year === loaded.last.year && m.month === loaded.last.month) break;
      m = shiftMonth(m.year, m.month, 1);
    }
    return result;
  }, [loaded]);

  return { days, loading, error, topDate, setTopDate, loadEarlier, loadLater, retry };
}
