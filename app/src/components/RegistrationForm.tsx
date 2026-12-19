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

import { CONSENT_TEXT } from '../constants/consent';
import { theme } from '../constants/theme';
import {
  normalizePhone,
  validateRegistration,
  type RegistrationErrors,
  type RegistrationField,
} from '../lib/registrationValidation';
import { registerMember } from '../services/registration';

const NETWORK_MESSAGE = 'Something went wrong. Please check your connection and try again.';

export function RegistrationForm() {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [repeatPassword, setRepeatPassword] = useState('');
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<RegistrationErrors>({});
  const [formMessage, setFormMessage] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const busy = useRef(false);

  async function submit() {
    if (busy.current) return;
    setFormMessage(undefined);

    const found = validateRegistration({ username, email, phone, password, repeatPassword, consent });
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    busy.current = true;
    setSubmitting(true);
    try {
      const result = await registerMember({
        username: username.trim(),
        email: email.trim(),
        phone: normalizePhone(phone),
        password,
      });
      if (result.ok) {
        setDone(true);
      } else if (result.kind === 'username_taken') {
        setErrors({ username: 'This username is taken. Please choose a different username.' });
      } else if (result.kind === 'email_taken') {
        setErrors({ email: 'This e-mail is already registered. Please use a different e-mail.' });
      } else {
        setFormMessage(NETWORK_MESSAGE);
      }
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  }

  function fieldError(field: RegistrationField) {
    const message = errors[field];
    if (!message) return null;
    return (
      <Text
        testID={`error-${field}`}
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={styles.error}
      >
        {message}
      </Text>
    );
  }

  if (done) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.content}>
          <Text accessibilityRole="header" style={styles.title}>
            Almost done
          </Text>
          <Text accessibilityLiveRegion="polite" style={styles.body}>
            We sent a confirmation e-mail. Please confirm your e-mail before logging in.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text accessibilityRole="header" style={styles.title}>
            Register
          </Text>

          <TextInput
            accessibilityLabel="Username"
            placeholder="Username"
            style={styles.input}
            value={username}
            onChangeText={setUsername}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={40}
          />
          {fieldError('username')}

          <TextInput
            accessibilityLabel="E-mail"
            placeholder="E-mail"
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            autoComplete="email"
            textContentType="emailAddress"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
          />
          {fieldError('email')}

          <TextInput
            accessibilityLabel="Phone number"
            placeholder="Phone number"
            style={styles.input}
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
          />
          {fieldError('phone')}

          <TextInput
            accessibilityLabel="Password"
            placeholder="Password"
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            autoComplete="new-password"
            textContentType="newPassword"
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
          />
          {fieldError('password')}

          <TextInput
            accessibilityLabel="Repeat password"
            placeholder="Repeat password"
            style={styles.input}
            value={repeatPassword}
            onChangeText={setRepeatPassword}
            autoComplete="new-password"
            textContentType="newPassword"
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
          />
          {fieldError('repeatPassword')}

          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: consent }}
            accessibilityLabel={CONSENT_TEXT}
            onPress={() => setConsent((value) => !value)}
            style={styles.consentRow}
          >
            <View style={[styles.box, consent && styles.boxChecked]}>
              {consent ? <Text style={styles.tick}>✓</Text> : null}
            </View>
            <View style={styles.flex} testID="consent-text">
              {/* Read aloud once through the checkbox label, so hidden here to avoid a duplicate. */}
              <Text
                style={styles.body}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                {CONSENT_TEXT}
              </Text>
            </View>
          </Pressable>
          {fieldError('consent')}

          {formMessage ? (
            <Text
              testID="form-message"
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              style={styles.error}
            >
              {formMessage}
            </Text>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Register"
            accessibilityState={{ disabled: submitting, busy: submitting }}
            disabled={submitting}
            onPress={() => {
              void submit();
            }}
            style={[styles.button, submitting && styles.buttonDisabled]}
          >
            <Text style={styles.buttonText}>{submitting ? 'Registering...' : 'Register'}</Text>
          </Pressable>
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
  error: { fontSize: 14, color: '#B00020' },
  consentRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', paddingVertical: 8 },
  box: {
    width: 28,
    height: 28,
    borderWidth: 2,
    borderColor: theme.primary,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxChecked: { backgroundColor: theme.primary },
  tick: { color: theme.white, fontWeight: '700' },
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
