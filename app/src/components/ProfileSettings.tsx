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

import { theme } from '../constants/theme';
import { useTexts } from '../hooks/useLanguage';
import { useProfileSettings } from '../hooks/useProfileSettings';
import { languageNames } from '../i18n/texts';
import type { ProfileLanguage } from '../services/profile';

const LANGUAGES: { code: ProfileLanguage; label: string }[] = [
  { code: 'en', label: languageNames.en },
  { code: 'sk', label: languageNames.sk },
];

export function ProfileSettings() {
  const s = useProfileSettings();
  const { profile: profileTexts, auth } = useTexts();

  if (s.loadState === 'loading') {
    return (
      <View style={styles.center}>
        <ActivityIndicator testID="profile-loading" accessibilityLabel={auth.loading} color={theme.primary} />
      </View>
    );
  }

  if (s.loadState === 'error') {
    return (
      <View style={styles.center}>
        <Text testID="profile-load-error" accessibilityRole="alert" style={styles.error}>
          {profileTexts.loadError}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={profileTexts.tryAgain}
          onPress={s.load}
          style={styles.button}
        >
          <Text style={styles.buttonText}>{profileTexts.tryAgain}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>{profileTexts.nameLabel}</Text>
        <TextInput
          accessibilityLabel={profileTexts.nameLabel}
          style={styles.input}
          value={s.name}
          onChangeText={s.setName}
          autoCapitalize="none"
          autoCorrect={false}
        />
        {s.nameError ? (
          <Text testID="profile-error-name" accessibilityRole="alert" style={styles.error}>
            {s.nameError}
          </Text>
        ) : null}

        <Text style={styles.label}>{profileTexts.languageLabel}</Text>
        <View style={styles.row} accessibilityRole="radiogroup">
          {LANGUAGES.map(({ code, label }) => {
            const selected = s.language === code;
            return (
              <Pressable
                key={code}
                accessibilityRole="radio"
                accessibilityLabel={label}
                accessibilityState={{ selected }}
                onPress={() => s.setLanguage(code)}
                style={[styles.choice, selected && styles.choiceSelected]}
              >
                <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.label}>{profileTexts.passwordLabel}</Text>
        <TextInput
          accessibilityLabel={profileTexts.passwordLabel}
          style={styles.input}
          value={s.password}
          onChangeText={s.setPassword}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          textContentType="newPassword"
          autoComplete="new-password"
        />
        <Text style={styles.label}>{profileTexts.repeatLabel}</Text>
        <TextInput
          accessibilityLabel={profileTexts.repeatLabel}
          style={styles.input}
          value={s.repeat}
          onChangeText={s.setRepeat}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          textContentType="newPassword"
          autoComplete="new-password"
        />
        {s.passwordError ? (
          <Text testID="profile-error-password" accessibilityRole="alert" style={styles.error}>
            {s.passwordError}
          </Text>
        ) : null}

        {s.message ? (
          <Text
            testID="profile-message"
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={styles.message}
          >
            {s.message}
          </Text>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={profileTexts.save}
          accessibilityState={{ disabled: !s.canSave, busy: s.saving }}
          disabled={!s.canSave}
          onPress={() => {
            void s.save();
          }}
          style={[styles.button, !s.canSave && styles.buttonDisabled]}
        >
          <Text style={styles.buttonText}>{s.saving ? profileTexts.saving : profileTexts.save}</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, alignSelf: 'stretch' },
  center: { alignItems: 'center', gap: 12, padding: 20 },
  content: { padding: 20, gap: 8 },
  label: { fontSize: 16, fontWeight: '600', color: theme.text, marginTop: 8 },
  input: {
    borderWidth: 1,
    borderColor: theme.tabBarBorder,
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    color: theme.text,
    minHeight: 48,
  },
  row: { flexDirection: 'row', gap: 8 },
  choice: {
    flex: 1,
    minHeight: 48,
    borderWidth: 1,
    borderColor: theme.primary,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceSelected: { backgroundColor: theme.primary, borderWidth: 2 },
  choiceText: { fontSize: 16, color: theme.primary, fontWeight: '500' },
  choiceTextSelected: { color: theme.white, fontWeight: '700' },
  error: { fontSize: 14, color: '#B00020' },
  message: { fontSize: 14, color: theme.text },
  button: {
    backgroundColor: theme.primary,
    borderRadius: 8,
    minHeight: 48,
    minWidth: 120,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  buttonDisabled: { backgroundColor: theme.primaryMuted },
  buttonText: { color: theme.white, fontSize: 16, fontWeight: '600' },
});
