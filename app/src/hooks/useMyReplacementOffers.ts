import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert } from 'react-native';

import { formatCharge } from '../lib/teamFormat';
import {
  applyForOffer,
  listMyReplacementOffers,
  withdrawApplication,
  type MyOffer,
} from '../services/replacementOffers';
import { useOfferTexts } from './useLanguage';

export type MyOffersState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; offers: MyOffer[] };

/** Loads the offers meant for the member every time the tab gets focus; also applies and takes back. */
export function useMyReplacementOffers() {
  const offerTexts = useOfferTexts();
  const [state, setState] = useState<MyOffersState>({ status: 'loading' });
  const [busyOfferId, setBusyOfferId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const latest = useRef(0);
  const busy = useRef(false);

  const load = useCallback(async () => {
    const request = ++latest.current;
    const result = await listMyReplacementOffers();
    if (request !== latest.current) return; // a newer load is running or the tab was left
    setState(result.ok ? { status: 'ready', offers: result.offers } : { status: 'error' });
  }, []);

  /** Reloads without showing the loading state; on failure the old list stays. */
  const reloadQuietly = useCallback(async () => {
    const request = ++latest.current;
    const result = await listMyReplacementOffers();
    if (request !== latest.current) return;
    if (result.ok) setState({ status: 'ready', offers: result.offers });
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

  const run = useCallback(
    async (offerId: string, action: () => Promise<void>) => {
      if (busy.current) return;
      busy.current = true;
      setBusyOfferId(offerId);
      setNotice(null);
      try {
        await action();
      } finally {
        busy.current = false;
        setBusyOfferId(null);
      }
    },
    [],
  );

  const doApply = useCallback(
    (offerId: string) =>
      run(offerId, async () => {
        const result = await applyForOffer(offerId);
        if (result.ok) {
          await reloadQuietly();
        } else if (result.reason === 'full') {
          setNotice(offerTexts.offerFull);
          await reloadQuietly();
        } else {
          setNotice(offerTexts.applyFailed);
        }
      }),
    [run, reloadQuietly, offerTexts],
  );

  const apply = useCallback(
    (offer: MyOffer) => {
      if (busy.current) return;
      setNotice(null);
      const chargeText = offer.charge === null ? offerTexts.noCharge : formatCharge(offer.charge);
      Alert.alert(offerTexts.confirmTitle, offerTexts.confirmCharge(chargeText), [
        { text: offerTexts.apply, onPress: () => void doApply(offer.id) },
        { text: offerTexts.cancel, style: 'cancel' },
      ]);
    },
    [doApply, offerTexts],
  );

  const withdraw = useCallback(
    (offerId: string) =>
      run(offerId, async () => {
        const result = await withdrawApplication(offerId);
        if (result.ok) await reloadQuietly();
        else setNotice(offerTexts.withdrawFailed);
      }),
    [run, reloadQuietly, offerTexts],
  );

  return { state, retry, apply, withdraw, busyOfferId, notice };
}
