import { useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { teamTexts } from '../constants/teamTexts';
import { theme } from '../constants/theme';
import { useManageTeams } from '../hooks/useManageTeams';
import { formatPlaceCourt, formatSeason, formatTimeRange, formatWeekday } from '../lib/teamFormat';

export function ManageTeamsScreen() {
  const router = useRouter();
  const { state, retry, setActive, saving, saveError } = useManageTeams();

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={styles.title}>
          {teamTexts.manageTeams}
        </Text>

        {state.status === 'loading' ? (
          <ActivityIndicator accessibilityLabel={teamTexts.loading} color={theme.blue} />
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
              const season = formatSeason(team.season, team.year);
              const place = formatPlaceCourt(team.place, team.court);
              return (
                <View key={team.id} testID={`team-row-${team.id}`} style={styles.row}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${teamTexts.addMembersEntry}: ${season}, ${team.place}`}
                    onPress={() => router.push({ pathname: '/add-members', params: { id: team.id } })}
                    style={styles.addButton}
                  >
                    <Text style={styles.addButtonText}>{teamTexts.addMembersEntry}</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${teamTexts.editEntry}: ${season}, ${team.place}`}
                    onPress={() => router.push({ pathname: '/edit-team', params: { id: team.id } })}
                    style={styles.details}
                  >
                    <Text style={styles.text}>{season}</Text>
                    <Text style={styles.text}>{place}</Text>
                    <Text style={styles.text}>{formatWeekday(team.weekday)}</Text>
                    <Text style={styles.text}>{formatTimeRange(team.startTime, team.endTime)}</Text>
                    {team.active ? null : <Text style={styles.inactive}>{teamTexts.inactive}</Text>}
                  </Pressable>
                  <Switch
                    accessibilityRole="switch"
                    accessibilityLabel={`${teamTexts.activeLabel}: ${season}, ${team.place}`}
                    value={team.active}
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
  title: { fontSize: 24, fontWeight: '600', color: theme.text },
  body: { fontSize: 16, color: theme.text },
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
    borderBottomColor: '#E0E0E0',
    backgroundColor: theme.white,
  },
  details: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 12,
    minHeight: 44,
  },
  text: { fontSize: 16, color: theme.text },
  inactive: { fontSize: 16, fontWeight: 'bold', color: '#B00020' },
  button: {
    backgroundColor: theme.blue,
    borderRadius: 8,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  addButton: {
    borderWidth: 1,
    borderColor: theme.blue,
    borderRadius: 8,
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  addButtonText: { fontSize: 16, color: theme.blue, fontWeight: '600' },
  buttonText: { color: theme.white, fontSize: 16, fontWeight: '600' },
});
