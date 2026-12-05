import { StyleSheet, Text, View } from 'react-native';

import { theme } from '../constants/theme';
import {
  formatPlaceCourt,
  formatPlayers,
  formatSeason,
  formatTimeRange,
  formatWeekday,
} from '../lib/teamFormat';
import type { TeamSummary } from '../services/teams';

export function TeamListItem({ team }: { team: TeamSummary }) {
  return (
    <View style={styles.row}>
      <Text style={styles.strong}>{formatSeason(team.season, team.year)}</Text>
      <Text style={styles.strong}>{formatPlaceCourt(team.place, team.court)}</Text>
      <Text style={styles.text}>{formatWeekday(team.weekday)}</Text>
      <Text style={styles.text}>{formatTimeRange(team.startTime, team.endTime)}</Text>
      <Text style={styles.text}>{formatPlayers(team.players)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.blue,
    borderRadius: 8,
    backgroundColor: theme.white,
  },
  strong: { fontSize: 16, fontWeight: '600', color: theme.text },
  text: { fontSize: 16, color: theme.text },
});
