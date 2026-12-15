import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { validateTeamEdit, type TeamEditValues, type TeamErrors } from '../lib/teamValidation';
import { getOwnedTeam, updateTeamDetails, updateTeamMembers, type EditableTeam } from '../services/teams';
import { useLanguage } from './useLanguage';
import { useTeamMembers } from './useTeamMembers';

export type EditTeamState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; team: EditableTeam };

const EMPTY: TeamEditValues = {
  weekday: null,
  startTime: null,
  endTime: null,
  seasonStart: null,
  seasonEnd: null,
  totalCharge: '',
  chargePerPerson: '',
};

function sameValues(a: TeamEditValues, b: TeamEditValues): boolean {
  return (Object.keys(a) as (keyof TeamEditValues)[]).every((key) => a[key] === b[key]);
}

/** Loads one owned team and its members, holds the entries and stores everything with one Save. */
export function useEditTeam(teamId: string | undefined) {
  const router = useRouter();
  const { language } = useLanguage();
  const [state, setState] = useState<EditTeamState>({ status: 'loading' });
  const [values, setValues] = useState<TeamEditValues>(EMPTY);
  // The team values as stored on the server; a retry after a partly failed save does not send them again.
  const [stored, setStored] = useState<TeamEditValues>(EMPTY);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const busy = useRef(false);
  const mounted = useRef(true);
  const loaded = useRef(false);
  const memberState = useTeamMembers(teamId);
  const { members, removed, roster, changed: membersChanged } = memberState;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    const result = teamId ? await getOwnedTeam(teamId) : { ok: false as const };
    if (!mounted.current) return;
    if (result.ok) {
      loaded.current = true;
      setValues(result.team.schedule);
      setStored(result.team.schedule);
      setState({ status: 'ready', team: result.team });
    } else {
      setState({ status: 'error' });
    }
  }, [teamId]);

  // Loads once when the screen gets focus; a later focus never overwrites what the owner already entered.
  useFocusEffect(
    useCallback(() => {
      if (!loaded.current) void load();
    }, [load]),
  );

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    void load();
  }, [load]);

  function set<K extends keyof TeamEditValues>(key: K, value: TeamEditValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  // Errors appear after the first "Save" and then follow the entries.
  const errors: TeamErrors = submitted ? validateTeamEdit(values, language) : {};

  const teamChanged = !sameValues(values, stored);
  const canSave = state.status === 'ready' && roster.status === 'ready' && (teamChanged || membersChanged) && !saving;

  async function save() {
    if (busy.current || !teamId || !canSave) return;
    setSubmitted(true);
    setSaveError(false);
    if (Object.keys(validateTeamEdit(values)).length > 0) return;

    busy.current = true;
    setSaving(true);
    try {
      if (teamChanged) {
        const result = await updateTeamDetails(teamId, values);
        if (!mounted.current) return;
        if (!result.ok) {
          setSaveError(true);
          return;
        }
        setStored(values);
      }
      if (membersChanged) {
        const result = await updateTeamMembers(teamId, {
          add: members.map((m) => m.id),
          removeUsers: removed.filter((r) => r.kind === 'user').map((r) => r.id),
          removeExternal: removed.filter((r) => r.kind === 'external').map((r) => r.id),
        });
        if (!mounted.current) return;
        if (!result.ok) {
          setSaveError(true);
          return;
        }
      }
      router.back();
    } finally {
      busy.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  const { retry: retryRoster, add, remove, markRemoved } = memberState;
  return {
    state,
    retry,
    values,
    set,
    errors,
    canSave,
    saving,
    saveError,
    save,
    members,
    removed,
    roster,
    retryRoster,
    add,
    remove,
    markRemoved,
  };
}
