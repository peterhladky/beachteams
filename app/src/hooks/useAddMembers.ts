import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { getTeamRoster, updateTeamMembers, type Member, type RosterEntry } from '../services/teams';

export type RosterState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; roster: RosterEntry[] };

/**
 * Holds the people chosen to be added and the members marked for removal, and saves both in one request.
 * Nothing is sent before Save; a failed save keeps everything.
 */
export function useAddMembers(teamId: string | undefined) {
  const router = useRouter();
  const [members, setMembers] = useState<Member[]>([]);
  const [removed, setRemoved] = useState<RosterEntry[]>([]);
  const [roster, setRoster] = useState<RosterState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const busy = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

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

  const canSave = members.length > 0 || removed.length > 0;

  const save = useCallback(async () => {
    if (busy.current || !teamId || !canSave) return;
    busy.current = true;
    setSaving(true);
    setSaveError(false);
    try {
      const result = await updateTeamMembers(teamId, {
        add: members.map((m) => m.id),
        removeUsers: removed.filter((r) => r.kind === 'user').map((r) => r.id),
        removeExternal: removed.filter((r) => r.kind === 'external').map((r) => r.id),
      });
      if (!mounted.current) return;
      if (result.ok) router.back();
      else setSaveError(true);
    } finally {
      busy.current = false;
      if (mounted.current) setSaving(false);
    }
  }, [teamId, members, removed, canSave, router]);

  return { members, add, remove, removed, markRemoved, roster, retry, canSave, save, saving, saveError };
}
