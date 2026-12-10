import { useCallback, useEffect, useRef, useState } from 'react';

import { listPlayNames, type PlayerName } from '../services/plays';

export type PlayPlayersState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; players: PlayerName[] };

/** Loads the player names of one team while the pop-up is open. */
export function usePlayPlayers(teamId: string, replacementDate?: string) {
  const [state, setState] = useState<PlayPlayersState>({ status: 'loading' });
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    const result = await listPlayNames(teamId, replacementDate);
    if (request !== latest.current) return;
    setState(result.ok ? { status: 'ready', players: result.players } : { status: 'error' });
  }, [teamId, replacementDate]);

  useEffect(() => {
    void load();
    return () => {
      latest.current += 1;
    };
  }, [load]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    void load();
  }, [load]);

  return { state, retry };
}
