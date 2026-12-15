import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { theme } from '../constants/theme';
import { useTeamTexts } from '../hooks/useLanguage';
import type { RosterState } from '../hooks/useTeamMembers';
import type { Member, RosterEntry } from '../services/teams';
import { MemberPicker } from './MemberPicker';

type Props = {
  teamId: string | undefined;
  roster: RosterState;
  removed: RosterEntry[];
  members: Member[];
  onRetry: () => void;
  onMarkRemoved: (entry: RosterEntry) => void;
  onAdd: (member: Member) => void;
  onRemoveAdded: (id: string) => void;
};

/** Current members with Remove, and the search to add more. Changes are only collected; the screen saves them. */
export function TeamMembersEditor({
  teamId,
  roster,
  removed,
  members,
  onRetry,
  onMarkRemoved,
  onAdd,
  onRemoveAdded,
}: Props) {
  const teamTexts = useTeamTexts();
  const t = teamTexts.roster;

  const askToRemove = (entry: RosterEntry) => {
    Alert.alert(t.confirmTitle(entry.name), undefined, [
      { text: teamTexts.cancel, style: 'cancel' },
      { text: t.remove, style: 'destructive', onPress: () => onMarkRemoved(entry) },
    ]);
  };

  const current = roster.status === 'ready' ? roster.roster.filter((m) => !removed.some((r) => r.id === m.id)) : [];

  return (
    <>
      <View style={styles.section}>
        <Text style={styles.heading}>{t.heading}</Text>
        {roster.status === 'loading' ? <ActivityIndicator accessibilityLabel={t.loading} color={theme.blue} /> : null}
        {roster.status === 'error' ? (
          <View style={styles.section}>
            <Text testID="roster-error" accessibilityRole="alert" style={styles.error}>
              {t.loadError}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel={teamTexts.tryAgain} onPress={onRetry} style={styles.button}>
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

      <MemberPicker members={members} onAdd={onAdd} onRemove={onRemoveAdded} teamId={teamId} />
    </>
  );
}

const styles = StyleSheet.create({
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
  buttonText: { color: theme.white, fontSize: 16, fontWeight: '600' },
});
