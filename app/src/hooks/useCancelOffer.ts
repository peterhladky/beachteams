import { useCallback, useRef, useState } from 'react';

import { cancelOffer } from '../services/replacementOffers';

/** State of the "Cancel this offer?" confirmation: the note, a busy flag and a failure flag. */
export function useCancelOffer(offerId: string, onCancelled: () => void) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const running = useRef(false); // a ref, so a second press in the same tick sends nothing

  const submit = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const trimmed = note.trim();
      const result = await cancelOffer(offerId, trimmed === '' ? null : trimmed);
      if (result.ok) {
        onCancelled();
      } else {
        setFailed(true);
      }
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, [note, offerId, onCancelled]);

  return { note, setNote, busy, failed, submit };
}
