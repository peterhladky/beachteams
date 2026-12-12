import { useCallback, useEffect, useState } from 'react';

import { getTeamRoster, type Member, type RosterEntry } from '../services/teams';

export type RosterState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; roster: RosterEntry[] };

/**
 * Loads the roster of a team and holds the people chosen to be added and the members marked for removal.
 * Nothing is sent from here; the Edit team screen saves the changes.
 */
export function useTeamMembers(teamId: string | undefined) {
  const [members, setMembers] = useState<Member[]>([]);
  const [removed, setRemoved] = useState<RosterEntry[]>([]);
  const [roster, setRoster] = useState<RosterState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const load = teamId ? getTeamRoster(teamId) : Promise.resolve({ ok: false } as const);
    void load.then((result) => {
      if (cancelled) return;
      setRoster(result.ok ? { status: 'ready', roster: result.roster } : { status: 'error' });
    });
    return () => {
      cancelled = true;
    };
  }, [teamId, attempt]);

  const retry = useCallback(() => {
    setRoster({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  const add = useCallback((member: Member) => {
    setMembers((current) => (current.some((m) => m.id === member.id) ? current : [...current, member]));
  }, []);

  const remove = useCallback((id: string) => {
    setMembers((current) => current.filter((m) => m.id !== id));
  }, []);

  const markRemoved = useCallback((entry: RosterEntry) => {
    if (entry.isOwner) return;
    setRemoved((current) => (current.some((r) => r.id === entry.id) ? current : [...current, entry]));
  }, []);

  const changed = members.length > 0 || removed.length > 0;

  return { members, add, remove, removed, markRemoved, roster, retry, changed };
}
