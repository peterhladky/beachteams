import { Alert, Pressable, StyleSheet, Text } from 'react-native';

import { theme } from '../constants/theme';
import { useTexts } from '../hooks/useLanguage';
import { signOut } from '../services/auth';
import { removeThisPhone } from '../services/pushTokens';

const REMOVE_TOKEN_TIMEOUT_MS = 3000;

/** Removes this phone's push token (needs the still-valid session), but never blocks log-out for long. */
async function removeTokenThenSignOut(): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.resolve(removeThisPhone()),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, REMOVE_TOKEN_TIMEOUT_MS);
      }),
    ]);
  } catch {
    // A failed removal must never stop the log-out.
  } finally {
    if (timer) clearTimeout(timer);
  }
  await signOut();
}

export function LogoutButton() {
  const authTexts = useTexts().auth;

  function ask() {
    Alert.alert(authTexts.logoutTitle, undefined, [
      { text: authTexts.cancel, style: 'cancel' },
      {
        text: authTexts.logoutButton,
        style: 'destructive',
        onPress: () => {
          void removeTokenThenSignOut();
        },
      },
    ]);
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={authTexts.logoutButton}
      onPress={ask}
      style={styles.button}
    >
      <Text style={styles.text}>{authTexts.logoutButton}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    backgroundColor: theme.primary,
    borderRadius: 8,
    minHeight: 48,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { color: theme.white, fontSize: 16, fontWeight: '600' },
});
