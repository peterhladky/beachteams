import { useCallback, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { theme } from '../constants/theme';
import { useOfferTexts, usePlayTexts } from '../hooks/useLanguage';
import { usePlayOffers } from '../hooks/usePlayOffers';
import { usePlayPlayers } from '../hooks/usePlayPlayers';
import { usePlayReplacements } from '../hooks/usePlayReplacements';
import type { Play } from '../services/plays';
import type { CancellableOffer } from '../services/replacementOffers';
import { CancelOfferModal } from './CancelOfferModal';
import { canCallForReplacement } from './ReplacementOfferButton';

type Props = {
  play: Play;
  expanded: boolean;
  onToggle: () => void;
  /** Optional button shown next to the row (not inside it), e.g. the "+" to call for a replacement. */
  action?: ReactNode;
};

/** One play of the day: a button that expands inline to show the players and replacements. */
export function PlayDayItem({ play, expanded, onToggle, action }: Props) {
  const playTexts = usePlayTexts();
  return (
    <View style={styles.item}>
      <View style={styles.headerRow}>
        <Pressable
          testID={`day-play-${play.teamId}`}
          accessibilityRole="button"
          accessibilityLabel={playTexts.entryLabel(play.place, play.court, play.startTime, play.endTime)}
          accessibilityState={{ expanded }}
          onPress={onToggle}
          style={[styles.header, styles.headerMain]}
        >
          <Text style={styles.place}>{play.place}</Text>
          <Text style={styles.body}>{`${playTexts.court} ${play.court}`}</Text>
          <Text style={styles.body}>{`${play.startTime} - ${play.endTime}`}</Text>
        </Pressable>
        {action ? <View style={styles.action}>{action}</View> : null}
      </View>
      {expanded ? <PlayDayDetails play={play} /> : null}
    </View>
  );
}

/** Mounted only while the play is expanded, so nothing is fetched for collapsed plays. */
export function PlayDayDetails({ play }: { play: Play }) {
  const playTexts = usePlayTexts();
  const { state, retry } = usePlayPlayers(play.teamId, play.asReplacement ? play.date : undefined);
  const offerTexts = useOfferTexts();
  const replacements = usePlayReplacements(play.teamId, play.date);
  const canCancel = canCallForReplacement(play);
  const playOffers = usePlayOffers(play.teamId, play.date, canCancel);
  const [cancelling, setCancelling] = useState<CancellableOffer | null>(null);
  const reloadReplacements = replacements.retry;
  const reloadOffers = playOffers.reload;
  const handleCancelled = useCallback(() => {
    setCancelling(null);
    reloadOffers();
    reloadReplacements();
  }, [reloadOffers, reloadReplacements]);

  return (
    <View style={styles.details}>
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

      {canCancel && playOffers.state.status === 'ready'
        ? playOffers.state.offers.map((offer) => (
            <View key={`offer-${offer.id}`} style={styles.block}>
              {offer.playerNames ? <Text style={styles.body}>{offer.playerNames}</Text> : null}
              <Pressable
                testID={`cancel-offer-${offer.id}`}
                accessibilityRole="button"
                accessibilityLabel={offerTexts.cancelOffer}
                onPress={() => setCancelling(offer)}
                style={styles.dangerButton}
              >
                <Text style={styles.buttonText}>{offerTexts.cancelOffer}</Text>
              </Pressable>
            </View>
          ))
        : null}

      {canCancel && playOffers.state.status === 'error' ? (
        <View style={styles.block}>
          <Text accessibilityRole="alert" style={styles.error}>
            {offerTexts.offersCancelLoadFailed}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={playTexts.tryAgain}
            onPress={playOffers.retry}
            style={styles.button}
          >
            <Text style={styles.buttonText}>{playTexts.tryAgain}</Text>
          </Pressable>
        </View>
      ) : null}

      {cancelling ? (
        <CancelOfferModal
          offerId={cancelling.id}
          playerNames={cancelling.playerNames}
          onCancelled={handleCancelled}
          onKeep={() => setCancelling(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  item: {
    backgroundColor: theme.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.inactiveTab,
    overflow: 'hidden',
  },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start' },
  headerMain: { flex: 1 },
  action: { padding: 12 },
  header: { minHeight: 48, padding: 12, gap: 2, justifyContent: 'center' },
  place: { fontSize: 18, fontWeight: '600', color: theme.text },
  details: { paddingHorizontal: 12, paddingBottom: 12, gap: 8 },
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
  dangerButton: {
    backgroundColor: '#B00020',
    borderRadius: 8,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  buttonText: { color: theme.white, fontSize: 16, fontWeight: '600' },
});
