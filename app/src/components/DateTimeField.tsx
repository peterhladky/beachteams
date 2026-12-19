import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { theme } from '../constants/theme';
import { useTeamTexts } from '../hooks/useLanguage';
import { dateFromDate, dateFromIso, dateFromTime, timeFromDate } from '../lib/teamFormat';

type Props = {
  label: string;
  mode: 'time' | 'date';
  /** "HH:MM" or "YYYY-MM-DD"; null when nothing is chosen. */
  value: string | null;
  /** True while this field's picker is shown (iOS). Only one picker is open at a time. */
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onChange: (value: string) => void;
  error?: string;
  errorTestID: string;
};

export function DateTimeField({ label, mode, value, open, onOpen, onClose, onChange, error, errorTestID }: Props) {
  const teamTexts = useTeamTexts();
  const toValue = mode === 'time' ? timeFromDate : dateFromDate;
  const startValue = mode === 'time' ? dateFromTime(value) : dateFromIso(value);

  function press() {
    if (Platform.OS === 'android') {
      // Native dialog; it closes itself after the choice.
      DateTimePickerAndroid.open({
        value: startValue,
        mode,
        is24Hour: true,
        onChange: (event, date) => {
          if (event.type === 'set' && date) onChange(toValue(date));
        },
      });
      return;
    }
    if (open) onClose();
    else onOpen();
  }

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${value ?? teamTexts.notSet}`}
        onPress={press}
        style={styles.button}
      >
        <Text style={[styles.value, !value && styles.placeholder]}>{value ?? teamTexts.notSet}</Text>
      </Pressable>
      {open && Platform.OS !== 'android' ? (
        <View>
          <DateTimePicker
            value={startValue}
            mode={mode}
            is24Hour
            display="spinner"
            onChange={(event, date) => {
              if (event.type === 'set' && date) onChange(toValue(date));
            }}
          />
          <Pressable accessibilityRole="button" accessibilityLabel={teamTexts.done} onPress={onClose} style={styles.done}>
            <Text style={styles.doneText}>{teamTexts.done}</Text>
          </Pressable>
        </View>
      ) : null}
      {error ? (
        <Text testID={errorTestID} accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 4 },
  label: { fontSize: 16, fontWeight: '600', color: theme.text },
  button: {
    borderWidth: 1,
    borderColor: theme.primary,
    borderRadius: 8,
    padding: 12,
    minHeight: 48,
    justifyContent: 'center',
  },
  value: { fontSize: 16, color: theme.text },
  placeholder: { color: '#4B5563' },
  done: { alignSelf: 'flex-end', padding: 12, minHeight: 48, justifyContent: 'center' },
  doneText: { fontSize: 16, fontWeight: '600', color: theme.primary },
  error: { fontSize: 14, color: '#B00020' },
});
