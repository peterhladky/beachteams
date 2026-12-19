import { Alert, Pressable, StyleSheet, Text } from 'react-native';

import { theme } from '../constants/theme';
import { useTexts } from '../hooks/useLanguage';
import { signOut } from '../services/auth';

export function LogoutButton() {
  const authTexts = useTexts().auth;

  function ask() {
    Alert.alert(authTexts.logoutTitle, undefined, [
      { text: authTexts.cancel, style: 'cancel' },
      {
        text: authTexts.logoutButton,
        style: 'destructive',
        onPress: () => {
          void signOut();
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
