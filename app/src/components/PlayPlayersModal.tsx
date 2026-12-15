import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { theme } from '../constants/theme';
import { useOfferTexts, usePlayTexts } from '../hooks/useLanguage';
import { usePlayPlayers } from '../hooks/usePlayPlayers';
import { usePlayReplacements } from '../hooks/usePlayReplacements';
import { isPastDay } from '../lib/offerValidation';
import { ReplacementOfferForm } from './ReplacementOfferForm';

type Props = {
  teamId: string;
  date: string;
  title: string;
  /** I am not in the team: I only hold a replacement place for this play. */
  asReplacement?: boolean;
  onClose: () => void;
};

/**
 * Pop-up with the names of the players of one team. Mounted only while it is open.
 * The replacement offer form is shown in this same Modal (nested modals are unreliable on iOS).
 */
export function PlayPlayersModal({ teamId, date, title, asReplacement, onClose }: Props) {
  const playTexts = usePlayTexts();
  const offerTexts = useOfferTexts();
  const { state, retry } = usePlayPlayers(teamId, asReplacement ? date : undefined);
  const replacements = usePlayReplacements(teamId, date);
  const [formOpen, setFormOpen] = useState(false);
  const [saved, setSaved] = useState(false);

  const openForm = () => {
    setSaved(false);
    setFormOpen(true);
  };
  const handleSaved = () => {
    setFormOpen(false);
    setSaved(true);
  };

  if (formOpen) {
    return (
      <Modal transparent animationType="fade" onRequestClose={() => setFormOpen(false)}>
        <View style={styles.backdrop}>
          <View style={styles.card}>
            <Text style={styles.subtitle}>{title}</Text>
            <ReplacementOfferForm
              teamId={teamId}
              date={date}
              onSaved={handleSaved}
              onCancel={() => setFormOpen(false)}
            />
          </View>
        </View>
      </Modal>
    );
  }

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

            {state.status === 'ready' && replacements.state.status === 'ready'
              ? replacements.state.names.map((name, index) => (
                  <View key={`r-${index}-${name}`} style={styles.playerRow}>
                    <Text accessibilityLabel={playTexts.replacementLabel} style={styles.tag}>
                      {playTexts.replacementMarker}
                    </Text>
                    <Text style={styles.body}>{name}</Text>
                  </View>
                ))
              : null}

            {state.status === 'ready' && replacements.state.status === 'error' ? (
              <View style={styles.block}>
                <Text accessibilityRole="alert" style={styles.error}>
                  {playTexts.replacementsError}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={playTexts.tryAgain}
                  onPress={replacements.retry}
                  style={styles.button}
                >
                  <Text style={styles.buttonText}>{playTexts.tryAgain}</Text>
                </Pressable>
              </View>
            ) : null}
          </ScrollView>

          {saved ? (
            <Text accessibilityRole="alert" style={styles.success}>
              {offerTexts.saved}
            </Text>
          ) : null}

          {!asReplacement && !isPastDay(date) ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={offerTexts.callButton}
              onPress={openForm}
              style={styles.button}
            >
              <Text style={styles.buttonText}>{offerTexts.callButton}</Text>
            </Pressable>
          ) : null}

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
  success: { fontSize: 16, color: theme.text, fontWeight: '600' },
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
