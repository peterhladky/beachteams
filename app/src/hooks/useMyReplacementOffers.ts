import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { listMyReplacementOffers, type MyOffer } from '../services/replacementOffers';

export type MyOffersState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; offers: MyOffer[] };

/** Loads the offers meant for the member every time the tab gets focus. */
export function useMyReplacementOffers() {
  const [state, setState] = useState<MyOffersState>({ status: 'loading' });
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    const result = await listMyReplacementOffers();
    if (request !== latest.current) return; // a newer load is running or the tab was left
    setState(result.ok ? { status: 'ready', offers: result.offers } : { status: 'error' });
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => {
        latest.current += 1; // ignore a late answer after leaving the tab
      };
    }, [load]),
  );

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    void load();
  }, [load]);

  return { state, retry };
}
