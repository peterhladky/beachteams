import { StyleSheet, Text, View } from 'react-native';

import type { Play } from '../services/plays';

export default function PlayItem({ play }: { play: Play }) {
  const date = play.startsAt.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  const time = play.startsAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return (
    <View testID="play-item" style={styles.item}>
      <Text style={styles.when}>{date}</Text>
      <Text>{time}</Text>
      <Text>{`${play.lengthMinutes} min`}</Text>
      <Text style={styles.venue}>{play.venue}</Text>
      <Text>{`Court ${play.court}`}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  item: { paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#ccc' },
  when: { fontWeight: '600' },
  venue: { fontWeight: '500' },
});
