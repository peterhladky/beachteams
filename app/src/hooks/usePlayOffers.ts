import { useCallback, useEffect, useRef, useState } from 'react';

import { listCancellableOffers, type CancellableOffer } from '../services/replacementOffers';

export type PlayOffersState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; offers: CancellableOffer[] };

/** Loads the offers of one play that I may cancel while the play is expanded. */
export function usePlayOffers(teamId: string, date: string, enabled: boolean) {
  const [state, setState] = useState<PlayOffersState>({ status: 'loading' });
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    const result = await listCancellableOffers(teamId, date);
    if (request !== latest.current) return;
    setState(result.ok ? { status: 'ready', offers: result.offers } : { status: 'error' });
  }, [teamId, date]);

  useEffect(() => {
    if (!enabled) return undefined;
    void load();
    return () => {
      latest.current += 1;
    };
  }, [load, enabled]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    void load();
  }, [load]);

  /** Loads again without showing a loading state (the old list stays visible until the new one arrives). */
  const reload = useCallback(() => {
    void load();
  }, [load]);

  return { state, retry, reload };
}
