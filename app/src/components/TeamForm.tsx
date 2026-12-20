import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SEASONS, WEEKDAYS } from '../constants/teamTexts';
import { theme } from '../constants/theme';
import { useLanguage, useTeamTexts } from '../hooks/useLanguage';
import type { ExternalPlayer } from '../lib/externalPlayerValidation';
import { validateTeam,type TeamErrors, type TeamField, type TeamFormValues } from '../lib/teamValidation';
import { createTeam, type Member } from '../services/teams';
import { DateTimeField } from './DateTimeField';
import { ExternalPlayerPicker } from './ExternalPlayerPicker';
import { MemberPicker } from './MemberPicker';

type PickerField = 'startTime' | 'endTime' | 'seasonStart' | 'seasonEnd';

export function TeamForm() {
  const router = useRouter();
  const { language } = useLanguage();
  const teamTexts = useTeamTexts();
  const [values, setValues] = useState<TeamFormValues>({
    season: null,
    year: String(new Date().getFullYear()),
    place: '',
    court: '',
    weekday: null,
    startTime: null,
    endTime: null,
    seasonStart: null,
    seasonEnd: null,
    totalCharge: '',
    chargePerPerson: '',
  });
  const [members, setMembers] = useState<Member[]>([]);
  const [externalPlayers, setExternalPlayers] = useState<ExternalPlayer[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [openPicker, setOpenPicker] = useState<PickerField | null>(null);
  const [saveError, setSaveError] = useState(false);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);

  // Errors appear after the first "Save" and then follow the entries.
  const errors: TeamErrors = submitted ? validateTeam(values, language) : {};

  function set<K extends keyof TeamFormValues>(key: K, value: TeamFormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function submit() {
    if (busy.current) return;
    setSubmitted(true);
    setSaveError(false);
    setOpenPicker(null);
    if (Object.keys(validateTeam(values, language)).length > 0) return;

    busy.current = true;
    setSaving(true);
    try {
      const result = await createTeam(
        values,
        members.map((m) => m.id),
        externalPlayers,
      );
      if (result.ok) router.back();
      else setSaveError(true);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  function fieldError(field: TeamField) {
    const message = errors[field];
    if (!message) return null;
    return (
      <Text testID={`error-${field}`} accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>
        {message}
      </Text>
    );
  }

  function picker(field: PickerField, mode: 'time' | 'date') {
    return (
      <DateTimeField
        label={teamTexts.labels[field]}
        mode={mode}
        value={values[field]}
        open={openPicker === field}
        onOpen={() => setOpenPicker(field)}
        onClose={() => setOpenPicker(null)}
        onChange={(value) => set(field, value)}
        error={errors[field]}
        errorTestID={`error-${field}`}
      />
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text accessibilityRole="header" style={styles.title}>
            {teamTexts.formTitle}
          </Text>

          <Text style={styles.label}>{teamTexts.labels.season}</Text>
          <View accessibilityRole="radiogroup" style={styles.options}>
            {SEASONS.map((season) => (
              <Option
                key={season.value}
                label={teamTexts.seasons[season.value]}
                selected={values.season === season.value}
                onPress={() => set('season', season.value)}
              />
            ))}
          </View>
          {fieldError('season')}

          <Text style={styles.label}>{teamTexts.labels.year}</Text>
          <TextInput
            accessibilityLabel={teamTexts.labels.year}
            style={styles.input}
            value={values.year}
            onChangeText={(text) => set('year', text)}
            keyboardType="number-pad"
            maxLength={6}
          />
          {fieldError('year')}

          <Text style={styles.label}>{teamTexts.labels.place}</Text>
          <TextInput
            accessibilityLabel={teamTexts.labels.place}
            style={styles.input}
            value={values.place}
            onChangeText={(text) => set('place', text)}
            maxLength={60}
          />
          {fieldError('place')}

          <Text style={styles.label}>{teamTexts.labels.court}</Text>
          <TextInput
            accessibilityLabel={teamTexts.labels.court}
            style={styles.input}
            value={values.court}
            onChangeText={(text) => set('court', text)}
            maxLength={10}
          />
          {fieldError('court')}

          <Text style={styles.label}>{teamTexts.labels.weekday}</Text>
          <View accessibilityRole="radiogroup" style={styles.options}>
            {WEEKDAYS.map((day) => (
              <Option
                key={day.value}
                label={teamTexts.weekdays[day.value - 1].label}
                selected={values.weekday === day.value}
                onPress={() => set('weekday', day.value)}
              />
            ))}
          </View>
          {fieldError('weekday')}

          {picker('startTime', 'time')}
          {picker('endTime', 'time')}
          {picker('seasonStart', 'date')}
          {picker('seasonEnd', 'date')}

          <Text style={styles.label}>{teamTexts.labels.totalCharge}</Text>
          <TextInput
            accessibilityLabel={teamTexts.labels.totalCharge}
            style={styles.input}
            value={values.totalCharge}
            onChangeText={(text) => set('totalCharge', text)}
            keyboardType="decimal-pad"
          />
          {fieldError('totalCharge')}

          <Text style={styles.label}>{teamTexts.labels.chargePerPerson}</Text>
          <TextInput
            accessibilityLabel={teamTexts.labels.chargePerPerson}
            style={styles.input}
            value={values.chargePerPerson}
            onChangeText={(text) => set('chargePerPerson', text)}
            keyboardType="decimal-pad"
          />
          {fieldError('chargePerPerson')}

          <MemberPicker
            members={members}
            onAdd={(member) =>
              setMembers((current) => (current.some((m) => m.id === member.id) ? current : [...current, member]))
            }
            onRemove={(id) => setMembers((current) => current.filter((m) => m.id !== id))}
          />

          <ExternalPlayerPicker
            players={externalPlayers}
            members={members}
            onAdd={(player) => setExternalPlayers((current) => [...current, player])}
            onRemove={(index) => setExternalPlayers((current) => current.filter((_, i) => i !== index))}
          />

          {saveError ? (
            <Text testID="save-error" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>
              {teamTexts.saveError}
            </Text>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={teamTexts.save}
            accessibilityState={{ disabled: saving, busy: saving }}
            disabled={saving}
            onPress={() => {
              void submit();
            }}
            style={[styles.button, saving && styles.buttonDisabled]}
          >
            <Text style={styles.buttonText}>{saving ? teamTexts.saving : teamTexts.save}</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Option({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={[styles.option, selected && styles.optionSelected]}
    >
      <Text style={[styles.optionText, selected && styles.optionTextSelected]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, backgroundColor: theme.white },
  content: { padding: 20, gap: 8 },
  title: { fontSize: 24, fontWeight: '600', color: theme.text, marginBottom: 8, textAlign: 'center' },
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
    backgroundColor: theme.primary,
    borderRadius: 8,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  buttonDisabled: { backgroundColor: theme.primaryMuted, opacity: 0.6 },
  buttonText: { color: theme.white, fontSize: 16, fontWeight: '600' },
});
