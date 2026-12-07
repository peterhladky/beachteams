import { useEffect, useState } from 'react';

import { searchMembers, searchTeamCandidates, type Member } from '../services/teams';

export const MIN_QUERY_LENGTH = 2;
export const MAX_SUGGESTIONS = 10;
const DEBOUNCE_MS = 300;

export type MemberSearch =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; members: Member[] }
  | { status: 'error' };

type Answer = { key: string; result: { ok: true; members: Member[] } | { ok: false } };

/**
 * Searches app users while the owner types. Below 2 trimmed characters nothing is searched.
 * Answers that belong to an older query are ignored.
 */
export function useMemberSearch(text: string, excludeIds: string[], teamId?: string): MemberSearch {
  const query = text.trim();
  const active = query.length >= MIN_QUERY_LENGTH;
  const excludeKey = excludeIds.join(',');
  const key = `${teamId ?? ''}\u0000${query}\u0000${excludeKey}`;
  const [answer, setAnswer] = useState<Answer | null>(null);

  useEffect(() => {
    if (!active) return;
    let current = true;
    const exclude = excludeKey ? excludeKey.split(',') : [];
    const timer = setTimeout(() => {
      const request = teamId ? searchTeamCandidates(teamId, query, exclude) : searchMembers(query, exclude);
      void request.then((result) => {
        if (current) setAnswer({ key, result });
      });
    }, DEBOUNCE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [active, query, excludeKey, key, teamId]);

  if (!active) return { status: 'idle' };
  if (!answer || answer.key !== key) return { status: 'loading' };
  if (!answer.result.ok) return { status: 'error' };
  const hidden = new Set(excludeIds);
  return {
    status: 'ready',
    members: answer.result.members.filter((m) => !hidden.has(m.id)).slice(0, MAX_SUGGESTIONS),
  };
}
