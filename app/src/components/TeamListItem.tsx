import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { theme } from '../constants/theme';
import { useLanguage, useTeamTexts } from '../hooks/useLanguage';
import {
  formatPlaceCourt,
  formatPlayers,
  formatSeason,
  formatTimeRange,
  formatWeekday,
} from '../lib/teamFormat';
import { listTeamPlayers, type ListedTeam } from '../services/teams';
import { TeamPlayers, type PlayersState } from './TeamPlayers';

export function TeamListItem({ team }: { team: ListedTeam }) {
  const { language } = useLanguage();
  const teamTexts = useTeamTexts();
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
  const textStyle = team.active ? [styles.text, weight] : [styles.text, weight, styles.inactive];

  return (
    <View testID={`team-row-${team.id}`} style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={toggle}
        style={styles.header}
      >
        <Text style={textStyle}>{formatSeason(team.season, team.year, language)}</Text>
        <Text style={textStyle}>{formatPlaceCourt(team.place, team.court)}</Text>
        <Text style={textStyle}>{formatWeekday(team.weekday, language)}</Text>
        <Text style={textStyle}>{formatTimeRange(team.startTime, team.endTime)}</Text>
        <Text style={textStyle}>{formatPlayers(team.players)}</Text>
        {team.active ? null : <Text style={textStyle}>{teamTexts.inactive}</Text>}
      </Pressable>
      {expanded && players ? <TeamPlayers state={players} onRetry={() => void load()} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    paddingVertical: 4,
    paddingHorizontal: 2,
    borderBottomWidth: 1,
    borderBottomColor: '#E0E0E0',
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
  inactive: { color: '#B00020', fontStyle: 'italic' },
});
