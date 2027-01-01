import { Pressable, StyleSheet, Text, View } from 'react-native';

import { theme } from '../constants/theme';
import { useLanguage, useOfferTexts } from '../hooks/useLanguage';
import { formatCharge, formatPlaceCourt, formatPlayDate, formatSeason, formatTimeRange } from '../lib/teamFormat';
import type { MyOffer } from '../services/replacementOffers';

// Small volleyball ball between the parts of a row (decorative, hidden from screen readers).
function Splitter() {
  return (
    <Text style={styles.splitter} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      🏐
    </Text>
  );
}

/** One offer meant for the member. Read-only; names only, never contact data. */
export function ReplacementOfferCard({
  offer,
  onApply,
  onWithdraw,
  busy,
}: {
  offer: MyOffer;
  onApply: () => void;
  onWithdraw: () => void;
  busy: boolean;
}) {
  const offerTexts = useOfferTexts();
  const { language } = useLanguage();
  return (
    <View testID={`offer-card-${offer.id}`} style={[styles.card, offer.cancelled ? styles.cardCancelled : null]}>
      {offer.cancelled ? (
        <>
          <Text style={styles.cancelled}>{offerTexts.cancelled}</Text>
          {offer.cancelNote ? <Text style={styles.cancelNote}>{offer.cancelNote}</Text> : null}
        </>
      ) : null}
      <View style={styles.row}>
        <Text style={styles.lineBold}>{formatPlayDate(offer.playDate, language)}</Text>
        <Splitter />
        <Text style={styles.lineBold}>{formatTimeRange(offer.startTime, offer.endTime)}</Text>
        <Splitter />
        <Text style={styles.lineBold}>{formatPlaceCourt(offer.place, offer.court)}</Text>
      </View>
      <View style={styles.row}>
        <Text style={styles.line}>{offer.charge === null ? offerTexts.noCharge : formatCharge(offer.charge)}</Text>
        <Splitter />
        <Text style={styles.team}>
          {offerTexts.team} {formatSeason(offer.season, offer.year)}
        </Text>
      </View>
      <View style={styles.players}>
        {offer.players.map((player, index) => (
          <View key={`${index}-${player.name}`} testID={`offer-player-${offer.id}-${index}`} style={styles.player}>
            <Text style={styles.name}>{player.name}</Text>
            {player.isOwner ? <Text style={styles.tag}>{offerTexts.owner}</Text> : null}
            {player.needsReplacement ? <Text style={styles.mark}>{offerTexts.needsReplacement}</Text> : null}
          </View>
        ))}
      </View>
      {offer.cancelled ? null : (
        <Text style={styles.places}>{offerTexts.placesTaken(offer.placesTaken, offer.placesTotal)}</Text>
      )}
      {offer.cancelled ? null : offer.iHoldPlace ? (
        <>
          <Text style={styles.holding}>{offerTexts.youHavePlace}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={offerTexts.takeBack}
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={onWithdraw}
            style={[styles.button, busy ? styles.buttonBusy : null]}
          >
            <Text style={styles.buttonText}>{offerTexts.takeBack}</Text>
          </Pressable>
        </>
      ) : offer.placesTaken < offer.placesTotal ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={offerTexts.apply}
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={onApply}
          style={[styles.button, busy ? styles.buttonBusy : null]}
        >
          <Text style={styles.buttonText}>{offerTexts.apply}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderBottomWidth: 1,
    borderBottomColor: theme.divider,
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 4,
    alignItems: 'center',
  },
  cardCancelled: { borderWidth: 2, borderColor: '#B00020', borderRadius: 8 },
  cancelled: { fontSize: 16, fontWeight: '700', color: '#B00020', textAlign: 'center' },
  cancelNote: { fontSize: 16, color: '#B00020', textAlign: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center' },
  splitter: { marginHorizontal: 8, fontSize: 12, textAlign: 'center' },
  team: { fontSize: 16, fontWeight: 'normal', color: theme.text, textAlign: 'center' },
  line: { fontSize: 16, fontWeight: 'normal', color: theme.text, textAlign: 'center' },
  lineBold: { fontSize: 16, fontWeight: 'bold', color: theme.text, textAlign: 'center' },
  places: { fontSize: 16, fontWeight: '600', color: theme.text, marginTop: 8, textAlign: 'center' },
  holding: { fontSize: 16, fontWeight: '600', color: theme.text, textAlign: 'center' },
  button: {
    backgroundColor: theme.primary,
    alignSelf: 'stretch',
    borderRadius: 8,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    marginTop: 8,
  },
  buttonBusy: { opacity: 0.5 },
  buttonText: { color: theme.white, fontSize: 16, fontWeight: '600', textAlign: 'center' },
  players: { marginTop: 8, gap: 6, alignItems: 'center' },
  player: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 8 },
  name: { fontSize: 16, color: theme.text, flexShrink: 1, textAlign: 'center' },
  tag: { fontSize: 14, color: theme.text, textAlign: 'center' },
  mark: {
    fontSize: 14,
    fontWeight: '600',
    color: '#8A1C00',
    backgroundColor: '#FDE7E1',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    textAlign: 'center',
  },
});
