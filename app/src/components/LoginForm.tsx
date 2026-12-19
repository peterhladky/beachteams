import { Link, useIsFocused } from 'expo-router';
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

import { authTexts } from '../constants/authTexts';
import { theme } from '../constants/theme';
import { signIn } from '../services/auth';

export function LoginForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);
  const busy = useRef(false);
  // The log-in screen stays mounted under the registration screen; show its fields only when it is in front.
  const focused = useIsFocused();

  async function submit() {
    if (busy.current) return;
    setMessage(undefined);
    if (email.trim() === '' || password === '') {
      setMessage(authTexts.credentialsError);
      return;
    }

    busy.current = true;
    setSubmitting(true);
    try {
      const result = await signIn(email.trim(), password);
      // On success the session change opens the tabs; nothing to do here.
      if (!result.ok) {
        setMessage(result.kind === 'credentials' ? authTexts.credentialsError : authTexts.networkError);
      }
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  }

  if (!focused) return null;

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text accessibilityRole="header" style={styles.title}>
            {authTexts.loginTitle}
          </Text>

          <TextInput
            accessibilityLabel={authTexts.emailLabel}
            placeholder={authTexts.emailLabel}
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="username"
            autoComplete="email"
          />

          <View style={styles.passwordRow}>
            <TextInput
              accessibilityLabel={authTexts.passwordLabel}
              placeholder={authTexts.passwordLabel}
              style={[styles.input, styles.flex]}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="password"
              autoComplete="current-password"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={showPassword ? authTexts.hidePassword : authTexts.showPassword}
              accessibilityState={{ expanded: showPassword }}
              onPress={() => setShowPassword((value) => !value)}
              style={styles.toggle}
            >
              <Text style={styles.toggleText}>
                {showPassword ? authTexts.hideShort : authTexts.showShort}
              </Text>
            </Pressable>
          </View>

          {message ? (
            <Text
              testID="login-message"
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              style={styles.error}
            >
              {message}
            </Text>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={authTexts.loginButton}
            accessibilityState={{ disabled: submitting, busy: submitting }}
            disabled={submitting}
            onPress={() => {
              void submit();
            }}
            style={[styles.button, submitting && styles.buttonDisabled]}
          >
            <Text style={styles.buttonText}>
              {submitting ? authTexts.loggingIn : authTexts.loginButton}
            </Text>
          </Pressable>

          <View style={styles.registerRow}>
            <Text style={styles.body}>{authTexts.registerHint}</Text>
            <Link href="/register" accessibilityRole="link" style={styles.link}>
              {authTexts.registerLink}
            </Link>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, backgroundColor: theme.white },
  content: { padding: 20, gap: 8 },
  title: { fontSize: 24, fontWeight: '600', color: theme.text, marginBottom: 8 },
  body: { fontSize: 16, color: theme.text },
  input: {
    borderWidth: 1,
    borderColor: theme.blue,
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    color: theme.text,
    minHeight: 48,
  },
  passwordRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  toggle: { minHeight: 48, minWidth: 64, alignItems: 'center', justifyContent: 'center' },
  toggleText: { fontSize: 16, color: theme.primary, fontWeight: '600' },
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
  registerRow: { flexDirection: 'row', gap: 8, alignItems: 'center', paddingVertical: 8 },
  link: { fontSize: 16, color: theme.blue, fontWeight: '600', minHeight: 48, textAlignVertical: 'center' },
});
