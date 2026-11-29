import { Link } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

export default function HomeScreen() {
  return (
    <View style={styles.container}>
      <Text accessibilityRole="header" style={styles.title}>
        Welcome
      </Text>
      <Text>This is the starting screen. Requirements will grow it into your app.</Text>
      <Link href="/plays" asChild>
        <Pressable accessibilityRole="link" accessibilityLabel="Upcoming plays" style={styles.linkBox}>
          <Text style={styles.link}>Upcoming plays</Text>
        </Pressable>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  linkBox: { marginTop: 16, paddingVertical: 8 },
  link: { fontSize: 16, color: '#1a56db' },
  title: { fontSize: 24, fontWeight: '600', marginBottom: 8 },
});
