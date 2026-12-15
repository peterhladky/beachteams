import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';

import { listOwnedTeams, setTeamActive, type OwnedTeam } from '../services/teams';
import { useTeamTexts } from './useLanguage';

export type ManageTeamsState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; teams: OwnedTeam[] };

/** Loads the teams I own on focus and switches their active flag; a row changes only after the server confirmed. */
export function useManageTeams() {
  const teamTexts = useTeamTexts();
  const [state, setState] = useState<ManageTeamsState>({ status: 'loading' });
  const [saving, setSaving] = useState<string[]>([]);
  const [saveError, setSaveError] = useState(false);
  const latest = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    const request = ++latest.current;
    const result = await listOwnedTeams();
    if (request !== latest.current) return;
    setState(result.ok ? { status: 'ready', teams: result.teams } : { status: 'error' });
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => {
        latest.current += 1;
      };
    }, [load]),
  );

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    void load();
  }, [load]);

  const save = useCallback(async (id: string, active: boolean) => {
    setSaveError(false);
    setSaving((ids) => [...ids, id]);
    const result = await setTeamActive(id, active);
    if (!mounted.current) return;
    setSaving((ids) => ids.filter((x) => x !== id));
    if (!result.ok) {
      setSaveError(true);
      return;
    }
    setState((current) =>
      current.status === 'ready'
        ? { status: 'ready', teams: current.teams.map((t) => (t.id === id ? { ...t, active } : t)) }
        : current,
    );
  }, []);

  const setActive = useCallback(
    (id: string, active: boolean) => {
      if (saving.includes(id)) return;
      if (active) {
        void save(id, true);
        return;
      }
      Alert.alert(teamTexts.deactivateTitle, undefined, [
        { text: teamTexts.cancel, style: 'cancel' },
        { text: teamTexts.deactivate, onPress: () => void save(id, false) },
      ]);
    },
    [saving, save, teamTexts],
  );

  return { state, retry, setActive, saving, saveError };
}
