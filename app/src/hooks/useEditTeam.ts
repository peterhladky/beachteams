import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { validateSchedule, type ScheduleValues, type TeamErrors } from '../lib/teamValidation';
import { getOwnedTeam, updateTeamSchedule, type EditableTeam } from '../services/teams';

export type EditTeamState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; team: EditableTeam };

/** Loads one owned team, holds the schedule being edited and saves it. */
export function useEditTeam(teamId: string | undefined) {
  const router = useRouter();
  const [state, setState] = useState<EditTeamState>({ status: 'loading' });
  const [values, setValues] = useState<ScheduleValues>({
    weekday: null,
    startTime: null,
    endTime: null,
    seasonStart: null,
    seasonEnd: null,
  });
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const busy = useRef(false);
  const mounted = useRef(true);
  const loaded = useRef(false);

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

  function set<K extends keyof ScheduleValues>(key: K, value: ScheduleValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  // Errors appear after the first "Save" and then follow the entries.
  const errors: TeamErrors = submitted ? validateSchedule(values) : {};

  async function save() {
    if (busy.current || !teamId) return;
    setSubmitted(true);
    setSaveError(false);
    if (Object.keys(validateSchedule(values)).length > 0) return;

    busy.current = true;
    setSaving(true);
    try {
      const result = await updateTeamSchedule(teamId, values);
      if (!mounted.current) return;
      if (result.ok) router.back();
      else setSaveError(true);
    } finally {
      busy.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  return { state, retry, values, set, errors, saving, saveError, save };
}
