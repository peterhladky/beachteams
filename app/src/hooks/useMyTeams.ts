import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { listMyTeams, type TeamSummary } from '../services/teams';

export type MyTeamsState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; teams: TeamSummary[] };

/** Loads the member's teams whenever the screen gets focus, so a new team shows without a manual reload. */
export function useMyTeams() {
  const [state, setState] = useState<MyTeamsState>({ status: 'loading' });
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    const result = await listMyTeams();
    if (request !== latest.current) return; // a newer load is running
    setState(result.ok ? { status: 'ready', teams: result.teams } : { status: 'error' });
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => {
        latest.current += 1; // ignore a late answer after leaving the screen
      };
    }, [load]),
  );

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    void load();
  }, [load]);

  return { state, retry };
}
