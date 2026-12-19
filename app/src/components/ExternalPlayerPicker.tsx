import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { theme } from '../constants/theme';
import { useLanguage, useTeamTexts } from '../hooks/useLanguage';
import { validateExternalPlayer, type ContactKind, type ExternalPlayer } from '../lib/externalPlayerValidation';
import type { Member } from '../services/teams';

type Props = {
  players: ExternalPlayer[];
  members: Member[];
  onAdd: (player: ExternalPlayer) => void;
  onRemove: (index: number) => void;
};

export function ExternalPlayerPicker({ players, members, onAdd, onRemove }: Props) {
  const { language } = useLanguage();
  const t = useTeamTexts().external;
  const [name, setName] = useState('');
  const [kind, setKind] = useState<ContactKind>('email');
  const [contact, setContact] = useState('');
  const [error, setError] = useState<string | null>(null);

  function add() {
    const result = validateExternalPlayer({ name, kind, contact }, players, members, language);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    onAdd(result.player);
    setName('');
    setContact('');
  }

  const choices: { value: ContactKind; label: string }[] = [
    { value: 'email', label: t.email },
    { value: 'whatsapp', label: t.whatsapp },
  ];

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{t.title}</Text>
      <Text style={styles.hint}>{t.note}</Text>

      <TextInput
        accessibilityLabel={t.nameLabel}
        placeholder={t.nameLabel}
        placeholderTextColor="#6B7280"
        style={styles.input}
        value={name}
        onChangeText={setName}
        autoCorrect={false}
        maxLength={40}
      />

      <View accessibilityRole="radiogroup" style={styles.options}>
        {choices.map((choice) => {
          const selected = kind === choice.value;
          return (
            <Pressable
              key={choice.value}
              accessibilityRole="radio"
              accessibilityLabel={choice.label}
              accessibilityState={{ checked: selected }}
              onPress={() => setKind(choice.value)}
              style={[styles.option, selected && styles.optionSelected]}
            >
              <Text style={[styles.optionText, selected && styles.optionTextSelected]}>{choice.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <TextInput
        accessibilityLabel={t.contactLabel}
        placeholder={kind === 'email' ? 'name@example.com' : '+421 900 000 000'}
        placeholderTextColor="#6B7280"
        style={styles.input}
        value={contact}
        onChangeText={setContact}
        keyboardType={kind === 'email' ? 'email-address' : 'phone-pad'}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={254}
      />

      {error ? (
        <Text testID="external-error" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : null}

      <Pressable accessibilityRole="button" accessibilityLabel={t.add} onPress={add} style={styles.button}>
        <Text style={styles.buttonText}>{t.add}</Text>
      </Pressable>

      {players.map((player, index) => (
        <View key={`${index}-${player.name}`} style={styles.row}>
          <Text style={styles.rowName}>{`${player.name} (${t.marker})`}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t.remove} ${player.name}`}
            onPress={() => onRemove(index)}
            style={styles.removeButton}
          >
            <Text style={styles.removeText}>{t.remove}</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  label: { fontSize: 16, fontWeight: '600', color: theme.text },
  hint: { fontSize: 14, color: theme.text },
  input: {
    borderWidth: 1,
    borderColor: theme.blue,
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    color: theme.text,
    minHeight: 48,
  },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: {
    borderWidth: 1,
    borderColor: theme.primary,
    borderRadius: 8,
    paddingHorizontal: 12,
    minHeight: 48,
    justifyContent: 'center',
  },
  optionSelected: { backgroundColor: theme.primary },
  optionText: { fontSize: 16, color: theme.text },
  optionTextSelected: { color: theme.white, fontWeight: '600' },
  error: { fontSize: 14, color: '#B00020' },
  button: {
    borderWidth: 1,
    borderColor: theme.primary,
    borderRadius: 8,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { color: theme.primary, fontSize: 16, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowName: { flexShrink: 1, fontSize: 16, color: theme.text },
  removeButton: {
    minHeight: 48,
    minWidth: 48,
    paddingHorizontal: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  removeText: { fontSize: 16, color: theme.primary, fontWeight: '600' },
});
