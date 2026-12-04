import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { getInitialSession, subscribeToSession } from '../services/auth';

type SessionState = { session: Session | null; loading: boolean };

const SessionContext = createContext<SessionState>({ session: null, loading: true });

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ session: null, loading: true });

  useEffect(() => {
    let active = true;
    const stop = subscribeToSession((session) => {
      if (active) setState({ session, loading: false });
    });
    void getInitialSession().then((session) => {
      if (active) setState((prev) => (prev.loading ? { session, loading: false } : prev));
    });
    return () => {
      active = false;
      stop();
    };
  }, []);

  return <SessionContext.Provider value={state}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  return useContext(SessionContext);
}
