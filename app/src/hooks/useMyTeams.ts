import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { listMyTeams, type ListedTeam } from '../services/teams';

export type MyTeamsState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; teams: ListedTeam[] };

/**
 * Loads the member's teams whenever the screen gets focus, so a new team shows without a manual reload.
 * `showInactive` (off by default) adds the inactive teams; it is reset when the screen loses focus.
 */
export function useMyTeams() {
  const [state, setState] = useState<MyTeamsState>({ status: 'loading' });
  const [showInactive, setShowInactiveState] = useState(false);
  const includeInactive = useRef(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    const result = await listMyTeams({ includeInactive: includeInactive.current });
    if (request !== latest.current) return; // a newer load is running
    setState(result.ok ? { status: 'ready', teams: result.teams } : { status: 'error' });
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => {
        latest.current += 1; // ignore a late answer after leaving the screen
        includeInactive.current = false;
        setShowInactiveState(false);
      };
    }, [load]),
  );

  const setShowInactive = useCallback(
    (value: boolean) => {
      includeInactive.current = value;
      setShowInactiveState(value);
      setState({ status: 'loading' });
      void load();
    },
    [load],
  );

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    void load();
  }, [load]);

  return { state, retry, showInactive, setShowInactive };
}
