import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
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

import { WEEKDAYS } from '../constants/teamTexts';
import { theme } from '../constants/theme';
import { useEditTeam } from '../hooks/useEditTeam';
import { useLanguage, useTeamTexts } from '../hooks/useLanguage';
import { formatPlaceCourt, formatSeason } from '../lib/teamFormat';
import { DateTimeField } from './DateTimeField';
import { TeamMembersEditor } from './TeamMembersEditor';

type PickerField = 'startTime' | 'endTime' | 'seasonStart' | 'seasonEnd';

export function EditTeamScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { language } = useLanguage();
  const teamTexts = useTeamTexts();
  const {
    state,
    retry,
    values,
    set,
    errors,
    canSave,
    saving,
    saveError,
    save,
    members,
    removed,
    roster,
    retryRoster,
    add,
    remove,
    markRemoved,
  } = useEditTeam(id);
  const [openPicker, setOpenPicker] = useState<PickerField | null>(null);

  function charge(field: 'totalCharge' | 'chargePerPerson') {
    return (
      <>
        <Text style={styles.label}>{teamTexts.labels[field]}</Text>
        <TextInput
          accessibilityLabel={teamTexts.labels[field]}
          style={styles.input}
          value={values[field]}
          onChangeText={(text) => set(field, text)}
          keyboardType="decimal-pad"
        />
        {errors[field] ? (
          <Text testID={`error-${field}`} accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>
            {errors[field]}
          </Text>
        ) : null}
      </>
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
            {teamTexts.editTitle}
          </Text>

          {state.status === 'loading' ? (
            <ActivityIndicator accessibilityLabel={teamTexts.editLoading} color={theme.primary} />
          ) : null}

          {state.status === 'error' ? (
            <View style={styles.block}>
              <Text testID="edit-load-error" accessibilityRole="alert" style={styles.error}>
                {teamTexts.editLoadError}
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

          {state.status === 'ready' ? (
            <>
              <Text style={styles.summary}>
                {formatSeason(state.team.season, state.team.year, language)}, {formatPlaceCourt(state.team.place, state.team.court)}
              </Text>

              <Text style={styles.label}>{teamTexts.labels.weekday}</Text>
              <View accessibilityRole="radiogroup" style={styles.options}>
                {WEEKDAYS.map((day) => {
                  const selected = values.weekday === day.value;
                  return (
                    <Pressable
                      key={day.value}
                      accessibilityRole="radio"
                      accessibilityLabel={teamTexts.weekdays[day.value - 1].label}
                      accessibilityState={{ checked: selected }}
                      onPress={() => set('weekday', day.value)}
                      style={[styles.option, selected && styles.optionSelected]}
                    >
                      <Text style={[styles.optionText, selected && styles.optionTextSelected]}>
                        {teamTexts.weekdays[day.value - 1].label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {errors.weekday ? (
                <Text testID="error-weekday" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>
                  {errors.weekday}
                </Text>
              ) : null}

              {picker('startTime', 'time')}
              {picker('endTime', 'time')}
              {picker('seasonStart', 'date')}
              {picker('seasonEnd', 'date')}

              {charge('totalCharge')}
              {charge('chargePerPerson')}

              <TeamMembersEditor
                teamId={id}
                roster={roster}
                removed={removed}
                members={members}
                onRetry={retryRoster}
                onMarkRemoved={markRemoved}
                onAdd={add}
                onRemoveAdded={remove}
              />

              {saveError ? (
                <Text testID="save-error" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>
                  {teamTexts.editSaveError}
                </Text>
              ) : null}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={teamTexts.save}
                accessibilityState={{ disabled: !canSave, busy: saving }}
                disabled={!canSave}
                onPress={() => {
                  setOpenPicker(null);
                  void save();
                }}
                style={[styles.button, !canSave && styles.buttonDisabled]}
              >
                <Text style={styles.buttonText}>{saving ? teamTexts.saving : teamTexts.save}</Text>
              </Pressable>
            </>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, backgroundColor: theme.white },
  content: { padding: 20, gap: 8 },
  title: { fontSize: 24, fontWeight: '600', color: theme.text, marginBottom: 8, textAlign: 'center' },
  summary: { fontSize: 16, color: theme.text, marginBottom: 8 },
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
  block: { gap: 8 },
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
    paddingHorizontal: 16,
  },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: theme.white, fontSize: 16, fontWeight: '600' },
});
