import { useIsFocused, useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { theme } from '../constants/theme';
import { useTeamTexts } from '../hooks/useLanguage';
import { useMyTeams } from '../hooks/useMyTeams';
import { TeamListItem } from './TeamListItem';

export function MyTeamsScreen() {
  const router = useRouter();
  const teamTexts = useTeamTexts();
  // Tab screens stay mounted when you leave them; only the focused one renders its content.
  const focused = useIsFocused();
  const { state, retry, showInactive, setShowInactive } = useMyTeams();
  if (!focused) return null;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={styles.title}>
          {teamTexts.myTeams}
        </Text>

        <View style={styles.buttonRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={teamTexts.addTeam}
            onPress={() => router.push('/add-team')}
            style={[styles.button, styles.rowButton]}
          >
            <Text style={styles.buttonText}>{teamTexts.addTeam}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={teamTexts.manageTeams}
            onPress={() => router.push('/manage-teams')}
            style={[styles.button, styles.rowButton]}
          >
            <Text style={styles.buttonText}>{teamTexts.manageTeams}</Text>
          </Pressable>
        </View>

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>{teamTexts.showInactive}</Text>
          <Switch
            accessibilityRole="switch"
            accessibilityLabel={teamTexts.showInactive}
            accessibilityState={{ checked: showInactive }}
            value={showInactive}
            onValueChange={setShowInactive}
          />
        </View>

        {state.status === 'loading' ? (
          <ActivityIndicator accessibilityLabel={teamTexts.loading} color={theme.primary} />
        ) : null}

        {state.status === 'error' ? (
          <View style={styles.block}>
            <Text testID="teams-error" accessibilityRole="alert" style={styles.error}>
              {teamTexts.loadError}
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

        {state.status === 'ready' && state.teams.length === 0 ? (
          <Text testID="teams-empty" style={styles.body}>
            {teamTexts.empty}
          </Text>
        ) : null}

        {state.status === 'ready' ? state.teams.map((team) => <TeamListItem key={team.id} team={team} />) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.white },
  content: { padding: 20, gap: 12 },
  title: { fontSize: 24, fontWeight: '600', color: theme.rowText, textAlign: 'center', alignSelf: 'stretch' },
  body: { fontSize: 16, color: theme.text },
  block: { gap: 8 },
  buttonRow: { flexDirection: 'row', gap: 12 },
  rowButton: { flex: 1 },
  switchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 48,
  },
  switchLabel: { fontSize: 16, color: theme.text, flexShrink: 1 },
  error: { fontSize: 16, color: theme.error },
  button: {
    backgroundColor: theme.primary,
    borderRadius: 24,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  buttonText: { color: theme.white, fontSize: 16, fontWeight: '600' },
});
