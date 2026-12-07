import { useLocalSearchParams } from 'expo-router';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { teamTexts } from '../constants/teamTexts';
import { theme } from '../constants/theme';
import { useAddMembers } from '../hooks/useAddMembers';
import { MemberPicker } from './MemberPicker';

export function AddMembersScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { members, add, remove, save, saving, saveError } = useAddMembers(id);
  const disabled = saving || members.length === 0;

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text accessibilityRole="header" style={styles.title}>
            {teamTexts.addMembersTitle}
          </Text>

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
  error: { fontSize: 14, color: '#B00020' },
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
