import { StyleSheet, Text, View } from 'react-native';

import type { Play } from '../services/plays';

export default function PlayItem({ play }: { play: Play }) {
  const date = play.startsAt.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  const time = play.startsAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return (
    <View testID="play-item" style={styles.item}>
      <Text style={styles.when}>{date}</Text>
      <Text style={styles.detail}>{time}</Text>
      <Text style={styles.detail}>{`${play.lengthMinutes} min`}</Text>
      <Text style={[styles.detail, styles.venue]}>{play.venue}</Text>
      <Text style={styles.detail}>{`Court ${play.court}`}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  item: { padding: 16, borderRadius: 12, backgroundColor: '#f1f5f9', gap: 2 },
  when: { fontSize: 17, fontWeight: '700', marginBottom: 4 },
  detail: { fontSize: 15, color: '#1f2937' },
  venue: { marginTop: 6, fontWeight: '500' },
});
