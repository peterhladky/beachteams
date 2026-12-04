import { useIsFocused } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LogoutButton } from '../../components/LogoutButton';
import { theme } from '../../constants/theme';

export default function MyProfileScreen() {
  // Tab screens stay mounted when you leave them; only the focused one renders its content.
  const focused = useIsFocused();
  if (!focused) return null;
  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <Text accessibilityRole="header" style={styles.title}>
        My profile
      </Text>
      <View style={styles.action}>
        <LogoutButton />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.white,
  },
  title: { fontSize: 24, fontWeight: '600', color: theme.text },
  action: { marginTop: 24 },
});
