import { useCallback, useEffect, useRef, useState } from 'react';

import { listPlayReplacements } from '../services/plays';

export type PlayReplacementsState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; names: string[] };

/** Loads the replacement names of one play while the pop-up is open. */
export function usePlayReplacements(teamId: string, date: string) {
  const [state, setState] = useState<PlayReplacementsState>({ status: 'loading' });
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    const result = await listPlayReplacements(teamId, date);
    if (request !== latest.current) return;
    setState(result.ok ? { status: 'ready', names: result.names } : { status: 'error' });
  }, [teamId, date]);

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
