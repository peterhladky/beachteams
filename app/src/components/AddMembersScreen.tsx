import { useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { teamTexts } from '../constants/teamTexts';
import { theme } from '../constants/theme';
import { useAddMembers } from '../hooks/useAddMembers';
import type { RosterEntry } from '../services/teams';
import { MemberPicker } from './MemberPicker';

export function AddMembersScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { members, add, remove, removed, markRemoved, roster, retry, canSave, save, saving, saveError } =
    useAddMembers(id);
  const disabled = saving || !canSave;
  const t = teamTexts.roster;

  const askToRemove = (entry: RosterEntry) => {
    Alert.alert(t.confirmTitle(entry.name), undefined, [
      { text: teamTexts.cancel, style: 'cancel' },
      { text: t.remove, style: 'destructive', onPress: () => markRemoved(entry) },
    ]);
  };

  const current = roster.status === 'ready' ? roster.roster.filter((m) => !removed.some((r) => r.id === m.id)) : [];

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text accessibilityRole="header" style={styles.title}>
            {teamTexts.addMembersTitle}
          </Text>

          <View style={styles.section}>
            <Text style={styles.heading}>{t.heading}</Text>
            {roster.status === 'loading' ? (
              <ActivityIndicator accessibilityLabel={t.loading} color={theme.blue} />
            ) : null}
            {roster.status === 'error' ? (
              <View style={styles.section}>
                <Text testID="roster-error" accessibilityRole="alert" style={styles.error}>
                  {t.loadError}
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
            {current.map((entry) => (
              <View key={`${entry.kind}-${entry.id}`} style={styles.row}>
                <View style={styles.nameBox}>
                  <Text style={styles.name}>{entry.name}</Text>
                  {entry.isOwner ? <Text style={styles.marker}>{teamTexts.players.owner}</Text> : null}
                  {entry.kind === 'external' ? <Text style={styles.marker}>{teamTexts.external.marker}</Text> : null}
                </View>
                {entry.isOwner ? null : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${t.remove} ${entry.name}`}
                    onPress={() => askToRemove(entry)}
                    style={styles.removeButton}
                  >
                    <Text style={styles.removeText}>{t.remove}</Text>
                  </Pressable>
                )}
              </View>
            ))}
            {removed.length > 0 ? (
              <View style={styles.section}>
                <Text style={styles.marker}>{t.marked}</Text>
                {removed.map((entry) => (
                  <Text key={`${entry.kind}-${entry.id}`} style={styles.struck}>
                    {entry.name}
                  </Text>
                ))}
              </View>
            ) : null}
          </View>

          <MemberPicker members={members} onAdd={add} onRemove={remove} teamId={id} />

          {saveError ? (
            <Text testID="add-members-error" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>
              {teamTexts.addMembersSaveError}
            </Text>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={teamTexts.save}
            accessibilityState={{ disabled, busy: saving }}
            disabled={disabled}
            onPress={() => void save()}
            style={[styles.button, disabled && styles.buttonDisabled]}
          >
            <Text style={styles.buttonText}>{saving ? teamTexts.saving : teamTexts.save}</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, backgroundColor: theme.white },
  content: { padding: 20, gap: 12 },
  title: { fontSize: 24, fontWeight: '600', color: theme.text },
  heading: { fontSize: 16, fontWeight: '600', color: theme.text },
  section: { gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  nameBox: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  name: { fontSize: 16, color: theme.text },
  marker: { fontSize: 14, color: theme.text },
  struck: { fontSize: 14, color: theme.text, textDecorationLine: 'line-through' },
  error: { fontSize: 14, color: '#B00020' },
  removeButton: {
    minHeight: 48,
    minWidth: 48,
    paddingHorizontal: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  removeText: { fontSize: 16, color: theme.blue, fontWeight: '600' },
  button: {
    backgroundColor: theme.blue,
    borderRadius: 8,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: theme.white, fontSize: 16, fontWeight: '600' },
});
