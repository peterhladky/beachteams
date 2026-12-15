import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { theme } from '../constants/theme';
import { useTeamTexts } from '../hooks/useLanguage';
import type { TeamPlayer } from '../services/teams';

export type PlayersState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; players: TeamPlayer[] };

export function TeamPlayers({ state, onRetry }: { state: PlayersState; onRetry: () => void }) {
  const teamTexts = useTeamTexts();
  if (state.status === 'loading') {
    return (
      <View style={styles.box}>
        <ActivityIndicator accessibilityLabel={teamTexts.players.loading} color={theme.blue} />
      </View>
    );
  }

  if (state.status === 'error') {
    return (
      <View style={styles.box}>
        <Text style={styles.error}>{teamTexts.players.loadError}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={teamTexts.tryAgain}
          onPress={onRetry}
          style={styles.button}
        >
          <Text style={styles.buttonText}>{teamTexts.tryAgain}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.box}>
      {state.players.map((player, index) => {
        if (player.isExternal) {
          const marker = teamTexts.external.marker;
          return (
            <View key={`${index}-${player.username}`} style={styles.externalRow}>
              <Text
                accessibilityLabel={
                  player.contact
                    ? `${player.username}, ${marker}, ${player.contact}`
                    : `${player.username}, ${marker}`
                }
                style={styles.player}
              >
                {`${player.username} (${marker})`}
              </Text>
              {player.contact ? <Text style={styles.contact}>{player.contact}</Text> : null}
            </View>
          );
        }
        const text = player.isOwner ? `${player.username} (${teamTexts.players.owner})` : player.username;
        return (
          <Text
            key={`${index}-${player.username}`}
            accessibilityLabel={player.isOwner ? `${player.username}, ${teamTexts.players.owner}` : player.username}
            style={player.isOwner ? styles.owner : styles.player}
          >
            {text}
          </Text>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 6, paddingTop: 8, paddingLeft: 12 },
  player: { fontSize: 16, fontWeight: '400', color: theme.text },
  externalRow: { gap: 2 },
  contact: { fontSize: 14, color: theme.text },
  owner: { fontSize: 16, fontWeight: 'bold', color: theme.text },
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
