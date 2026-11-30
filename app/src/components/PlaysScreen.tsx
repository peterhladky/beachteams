import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useUpcomingPlays } from '../hooks/useUpcomingPlays';
import PlayItem from './PlayItem';

export default function PlaysScreen() {
  const { state, retry } = useUpcomingPlays();

  if (state.status === 'loading') {
    return (
      <View style={styles.center}>
        <ActivityIndicator accessibilityLabel="Loading plays" />
      </View>
    );
  }

  if (state.status === 'error') {
    return (
      <View style={styles.center}>
        <Text style={styles.message}>Could not load your plays</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Try again" onPress={retry} style={styles.button}>
          <Text style={styles.buttonText}>Try again</Text>
        </Pressable>
      </View>
    );
  }

  if (state.plays.length === 0) {
    return (
      <View style={styles.center}>
        <Text style={styles.message}>No plays planned yet.</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['left', 'right', 'bottom']}>
      <FlatList
        data={state.plays}
        keyExtractor={(p) => p.id}
        renderItem={({ item }) => <PlayItem play={item} />}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.list}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: '#fff' },
  message: { fontSize: 16, marginBottom: 12, textAlign: 'center' },
  button: { paddingVertical: 10, paddingHorizontal: 20, borderRadius: 8, backgroundColor: '#1a56db' },
  buttonText: { color: '#fff', fontWeight: '600' },
  safe: { flex: 1, backgroundColor: '#fff' },
  list: { padding: 16, gap: 12 },
});
