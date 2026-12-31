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

// Small volleyball ball between the parts of a row (decorative, hidden from screen readers).
export function Splitter() {
  return (
    <Text style={styles.splitter} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      🏐
    </Text>
  );
}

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

  const season = formatSeason(team.season, team.year, language);
  const placeCourt = formatPlaceCourt(team.place, team.court);
  const weekday = formatWeekday(team.weekday, language);
  const times = formatTimeRange(team.startTime, team.endTime);
  const playerCount = formatPlayers(team.players);
  const label = [season, placeCourt, weekday, times, playerCount, ...(team.active ? [] : [teamTexts.inactive])].join(', ');

  return (
    <View testID={`team-row-${team.id}`} style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded }}
        onPress={toggle}
        style={styles.header}
      >
        <View style={styles.line}>
          <Text style={textStyle}>{season}</Text>
          <Splitter />
          <Text style={textStyle}>{placeCourt}</Text>
        </View>
        <View style={styles.line}>
          <Text style={textStyle}>{weekday}</Text>
          <Splitter />
          <Text style={textStyle}>{times}</Text>
          <Splitter />
          <Text style={textStyle}>{playerCount}</Text>
        </View>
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
    borderBottomColor: theme.divider,
    backgroundColor: theme.white,
  },
  header: {
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    minHeight: 44,
  },
  line: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
  },
  splitter: { marginHorizontal: 8, fontSize: 12, textAlign: 'center' },
  text: { fontSize: 16, color: theme.rowText, textAlign: 'center' },
  owned: { fontWeight: 'bold' },
  normal: { fontWeight: '400' },
  inactive: { color: theme.rowTextInactive, fontStyle: 'italic' },
});
