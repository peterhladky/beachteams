import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { theme } from '../constants/theme';
import {
  formatPlaceCourt,
  formatPlayers,
  formatSeason,
  formatTimeRange,
  formatWeekday,
} from '../lib/teamFormat';
import { listTeamPlayers, type TeamSummary } from '../services/teams';
import { TeamPlayers, type PlayersState } from './TeamPlayers';

export function TeamListItem({ team }: { team: TeamSummary }) {
  const [expanded, setExpanded] = useState(false);
  const [players, setPlayers] = useState<PlayersState | null>(null);
  const mounted = useRef(true);
  const loadingRef = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setPlayers({ status: 'loading' });
    const result = await listTeamPlayers(team.id);
    loadingRef.current = false;
    if (!mounted.current) return;
    setPlayers(result.ok ? { status: 'ready', players: result.players } : { status: 'error' });
  }, [team.id]);

  const toggle = () => {
    const next = !expanded;
    setExpanded(next);
    if (next && (players === null || players.status === 'error')) void load();
  };

  const weight = team.isOwner ? styles.owned : styles.normal;

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={toggle}
        style={styles.header}
      >
        <Text style={[styles.text, weight]}>{formatSeason(team.season, team.year)}</Text>
        <Text style={[styles.text, weight]}>{formatPlaceCourt(team.place, team.court)}</Text>
        <Text style={[styles.text, weight]}>{formatWeekday(team.weekday)}</Text>
        <Text style={[styles.text, weight]}>{formatTimeRange(team.startTime, team.endTime)}</Text>
        <Text style={[styles.text, weight]}>{formatPlayers(team.players)}</Text>
      </Pressable>
      {expanded && players ? <TeamPlayers state={players} onRetry={() => void load()} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    padding: 14,
    borderWidth: 1,
    borderColor: theme.blue,
    borderRadius: 8,
    backgroundColor: theme.white,
  },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 12,
    minHeight: 44,
  },
  text: { fontSize: 16, color: theme.text },
  owned: { fontWeight: 'bold' },
  normal: { fontWeight: '400' },
});
