import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { playTexts } from '../constants/playTexts';
import { theme } from '../constants/theme';
import { usePlayPlayers } from '../hooks/usePlayPlayers';

type Props = { teamId: string; title: string; onClose: () => void };

/** Pop-up with the names of the players of one team. Mounted only while it is open. */
export function PlayPlayersModal({ teamId, title, onClose }: Props) {
  const { state, retry } = usePlayPlayers(teamId);

  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.title}>
            {playTexts.playersTitle}
          </Text>
          <Text style={styles.subtitle}>{title}</Text>

          <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
            {state.status === 'loading' ? (
              <ActivityIndicator accessibilityLabel={playTexts.playersLoading} color={theme.blue} />
            ) : null}

            {state.status === 'error' ? (
              <View style={styles.block}>
                <Text accessibilityRole="alert" style={styles.error}>
                  {playTexts.playersError}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={playTexts.tryAgain}
                  onPress={retry}
                  style={styles.button}
                >
                  <Text style={styles.buttonText}>{playTexts.tryAgain}</Text>
                </Pressable>
              </View>
            ) : null}

            {state.status === 'ready' && state.players.length === 0 ? (
              <Text style={styles.body}>{playTexts.noPlayers}</Text>
            ) : null}

            {state.status === 'ready'
              ? state.players.map((player, index) => (
                  <View key={`${index}-${player.name}`} style={styles.playerRow}>
                    <Text style={styles.body}>{player.name}</Text>
                    {player.isOwner ? <Text style={styles.tag}>{`(${playTexts.owner})`}</Text> : null}
                    {player.isExternal ? <Text style={styles.tag}>{`(${playTexts.external})`}</Text> : null}
                  </View>
                ))
              : null}
          </ScrollView>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={playTexts.close}
            onPress={onClose}
            style={styles.button}
          >
            <Text style={styles.buttonText}>{playTexts.close}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
  card: { backgroundColor: theme.white, borderRadius: 12, padding: 20, gap: 12, maxHeight: '90%' },
  title: { fontSize: 20, fontWeight: '600', color: theme.text },
  subtitle: { fontSize: 14, color: theme.text },
  list: { flexGrow: 0 },
  listContent: { gap: 8 },
  block: { gap: 8 },
  playerRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'baseline' },
  body: { fontSize: 16, color: theme.text },
  tag: { fontSize: 14, color: theme.text },
  error: { fontSize: 16, color: '#B00020' },
  button: {
    backgroundColor: theme.blue,
    borderRadius: 8,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  buttonText: { color: theme.white, fontSize: 16, fontWeight: '600' },
});
