import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { addTeamMembers, type Member } from '../services/teams';

/** Holds the people chosen for a team (no duplicates) and saves them. A failed save keeps the list. */
export function useAddMembers(teamId: string | undefined) {
  const router = useRouter();
  const [members, setMembers] = useState<Member[]>([]);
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

  const add = useCallback((member: Member) => {
    setMembers((current) => (current.some((m) => m.id === member.id) ? current : [...current, member]));
  }, []);

  const remove = useCallback((id: string) => {
    setMembers((current) => current.filter((m) => m.id !== id));
  }, []);

  const save = useCallback(async () => {
    if (busy.current || !teamId || members.length === 0) return;
    busy.current = true;
    setSaving(true);
    setSaveError(false);
    try {
      const result = await addTeamMembers(
        teamId,
        members.map((m) => m.id),
      );
      if (!mounted.current) return;
      if (result.ok) router.back();
      else setSaveError(true);
    } finally {
      busy.current = false;
      if (mounted.current) setSaving(false);
    }
  }, [teamId, members, router]);

  return { members, add, remove, save, saving, saveError };
}
