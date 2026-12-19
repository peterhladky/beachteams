import { useIsFocused } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LogoutButton } from '../../components/LogoutButton';
import { ProfileSettings } from '../../components/ProfileSettings';
import { theme } from '../../constants/theme';
import { useTexts } from '../../hooks/useLanguage';

export default function MyProfileScreen() {
  const title = useTexts().tabs.myProfile;
  // Tab screens stay mounted when you leave them; only the focused one renders its content.
  const focused = useIsFocused();
  if (!focused) return null;
  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        <ProfileSettings />
        <View style={styles.action}>
          <LogoutButton />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.white },
  content: { alignItems: 'center', paddingVertical: 20 },
  title: { fontSize: 24, fontWeight: '600', color: theme.text, textAlign: 'center', alignSelf: 'stretch' },
  action: { marginVertical: 24 },
});
