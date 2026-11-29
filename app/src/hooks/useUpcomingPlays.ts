import { useCallback, useEffect, useState } from 'react';

import { fetchUpcomingPlays, type Play } from '../services/plays';

export type PlaysState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; plays: Play[] };

export function useUpcomingPlays() {
  const [state, setState] = useState<PlaysState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchUpcomingPlays().then(
      (plays) => {
        if (!cancelled) setState({ status: 'ready', plays });
      },
      () => {
        if (!cancelled) setState({ status: 'error' });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((a) => a + 1);
  }, []);

  return { state, retry };
}
