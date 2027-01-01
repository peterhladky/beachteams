import { useEffect } from 'react';

import { registerThisPhone } from '../services/pushTokens';
import { useSession } from './useSession';

/** Registers this phone for push notifications once per logged-in member. Silent on any failure. */
export function usePushRegistration(): void {
  const userId = useSession().session?.user.id;

  useEffect(() => {
    if (!userId) return;
    void Promise.resolve(registerThisPhone()).catch(() => undefined);
  }, [userId]);
}
