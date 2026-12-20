import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { theme } from '../constants/theme';
import { useTeamTexts } from '../hooks/useLanguage';
import { useMemberSearch } from '../hooks/useMemberSearch';
import type { Member } from '../services/teams';

type Props = {
  members: Member[];
  onAdd: (member: Member) => void;
  onRemove: (id: string) => void;
  /** When set, the search is made for this existing team (owner and current members are not suggested). */
  teamId?: string;
};

export function MemberPicker({ members, onAdd, onRemove, teamId }: Props) {
  const [text, setText] = useState('');
  const search = useMemberSearch(
    text,
    members.map((m) => m.id),
    teamId,
  );
  const t = useTeamTexts().members;

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{t.label}</Text>
      <TextInput
        accessibilityLabel={t.label}
        placeholder={t.placeholder}
        placeholderTextColor="#6B7280"
        style={styles.input}
        value={text}
        onChangeText={setText}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={40}
      />

      {search.status === 'loading' ? <Text style={styles.hint}>{t.searching}</Text> : null}
      {search.status === 'error' ? (
        <Text testID="members-search-error" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>
          {t.searchError}
        </Text>
      ) : null}
      {search.status === 'ready' && search.members.length === 0 ? <Text style={styles.hint}>{t.none}</Text> : null}
      {search.status === 'ready'
        ? search.members.map((member) => (
            <Pressable
              key={member.id}
              accessibilityRole="button"
              accessibilityLabel={member.username}
              onPress={() => {
                onAdd(member);
                setText('');
              }}
              style={styles.suggestion}
            >
              <Text style={styles.suggestionText}>{member.username}</Text>
              <Ionicons name="add-circle-outline" size={26} color={theme.primary} />
            </Pressable>
          ))
        : null}

      {members.length > 0 ? (
        <View style={styles.chosenList}>
          <Text style={styles.hint}>{t.chosen}</Text>
          {members.map((member) => (
            <View key={member.id} style={styles.chosenRow}>
              <Text style={styles.chosenName}>{member.username}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${t.remove} ${member.username}`}
                onPress={() => onRemove(member.id)}
                style={styles.removeButton}
              >
                <Ionicons name="trash-outline" size={24} color={theme.primary} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  label: { fontSize: 16, fontWeight: '600', color: theme.text },
  input: {
    borderWidth: 1,
    borderColor: theme.primary,
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    color: theme.text,
    minHeight: 48,
  },
  hint: { fontSize: 14, color: theme.text },
  error: { fontSize: 14, color: '#B00020' },
  suggestion: {
    borderWidth: 1,
    borderColor: theme.primary,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  suggestionText: { flexShrink: 1, fontSize: 16, color: theme.text },
  chosenList: { gap: 8 },
  chosenRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  chosenName: { flexShrink: 1, fontSize: 16, color: theme.text },
  removeButton: {
    minHeight: 48,
    minWidth: 48,
    paddingHorizontal: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
