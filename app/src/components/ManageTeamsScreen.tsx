import { useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { theme } from '../constants/theme';
import { useLanguage, useTeamTexts } from '../hooks/useLanguage';
import { useManageTeams } from '../hooks/useManageTeams';
import {
  formatPlaceCourt,
  formatSeason,
  formatSeasonLong,
  formatTimeRange,
  formatWeekdayLong,
} from '../lib/teamFormat';
import { Splitter } from './TeamListItem';

export function ManageTeamsScreen() {
  const router = useRouter();
  const { language } = useLanguage();
  const teamTexts = useTeamTexts();
  const { state, retry, setActive, saving, saveError } = useManageTeams();

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={styles.title}>
          {teamTexts.manageTeams}
        </Text>

        {state.status === 'loading' ? (
          <ActivityIndicator accessibilityLabel={teamTexts.loading} color={theme.primary} />
        ) : null}

        {state.status === 'error' ? (
          <View style={styles.block}>
            <Text testID="manage-error" accessibilityRole="alert" style={styles.error}>
              {teamTexts.manageLoadError}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={teamTexts.tryAgain}
              onPress={retry}
              style={styles.button}
            >
              <Text style={styles.buttonText}>{teamTexts.tryAgain}</Text>
            </Pressable>
          </View>
        ) : null}

        {saveError ? (
          <Text testID="manage-save-error" accessibilityRole="alert" style={styles.error}>
            {teamTexts.manageSaveError}
          </Text>
        ) : null}

        {state.status === 'ready' && state.teams.length === 0 ? (
          <Text testID="manage-empty" style={styles.body}>
            {teamTexts.manageEmpty}
          </Text>
        ) : null}

        {state.status === 'ready'
          ? state.teams.map((team) => {
              const season = formatSeason(team.season, team.year, language);
              const place = formatPlaceCourt(team.place, team.court);
              return (
                <View key={team.id} testID={`team-row-${team.id}`} style={styles.row}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${teamTexts.editEntry}: ${season}, ${team.place}`}
                    onPress={() => router.push({ pathname: '/edit-team', params: { id: team.id } })}
                    style={styles.details}
                  >
                    <View style={styles.line}>
                      <Text style={styles.text}>{formatSeasonLong(team.season, team.year, language)}</Text>
                      <Splitter />
                      <Text style={styles.text}>{place}</Text>
                    </View>
                    <View style={styles.line}>
                      <Text style={styles.text}>{formatWeekdayLong(team.weekday, language)}</Text>
                      <Splitter />
                      <Text style={styles.text}>{formatTimeRange(team.startTime, team.endTime)}</Text>
                      {team.active ? null : (
                        <>
                          <Splitter />
                          <Text style={styles.inactive}>{teamTexts.inactive}</Text>
                        </>
                      )}
                    </View>
                  </Pressable>
                  <Switch
                    accessibilityRole="switch"
                    accessibilityLabel={`${teamTexts.activeLabel}: ${season}, ${team.place}`}
                    value={team.active}
                    trackColor={{ false: theme.divider, true: theme.primary }}
                    disabled={saving.includes(team.id)}
                    onValueChange={(value) => setActive(team.id, value)}
                  />
                </View>
              );
            })
          : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.white },
  content: { padding: 20, gap: 12 },
  title: { fontSize: 24, fontWeight: '600', color: theme.rowText, textAlign: 'center' },
  body: { fontSize: 16, color: theme.rowText, textAlign: 'center' },
  block: { gap: 8 },
  error: { fontSize: 16, color: '#B00020' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 4,
    paddingHorizontal: 2,
    borderBottomWidth: 1,
    borderBottomColor: theme.divider,
    backgroundColor: theme.white,
  },
  details: {
    flex: 1,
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
  text: { fontSize: 16, color: theme.rowText, textAlign: 'center' },
  inactive: { fontSize: 16, fontWeight: 'bold', color: theme.error, textAlign: 'center' },
  button: {
    backgroundColor: theme.primary,
    borderRadius: 8,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  buttonText: { color: theme.white, fontSize: 16, fontWeight: '600' },
});
