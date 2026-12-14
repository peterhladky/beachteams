import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { authTexts } from '../constants/authTexts';
import { theme } from '../constants/theme';
import { LanguageProvider, useLanguage } from '../hooks/useLanguage';
import { SessionProvider, useSession } from '../hooks/useSession';

function RootStack() {
  const { session, loading } = useSession();
  const { loading: languageLoading } = useLanguage();

  // Wait for the saved session (and the member's saved language), so the guards never decide
  // with an unknown session and the member never sees English flash before Slovak.
  if (loading || languageLoading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator accessibilityLabel={authTexts.loadingSession} color={theme.blue} />
      </View>
    );
  }

  const loggedIn = !!session;
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!loggedIn}>
        <Stack.Screen name="login" />
        <Stack.Screen name="register" />
      </Stack.Protected>
      <Stack.Protected guard={loggedIn}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="add-team" />
        <Stack.Screen name="manage-teams" />
        <Stack.Screen name="edit-team" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SessionProvider>
      <LanguageProvider>
        <StatusBar style="auto" />
        <RootStack />
      </LanguageProvider>
    </SessionProvider>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.white },
});
