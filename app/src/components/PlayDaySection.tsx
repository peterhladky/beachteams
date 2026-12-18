import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { theme } from '../constants/theme';
import { useOfferTexts, usePlayTexts } from '../hooks/useLanguage';
import type { Play } from '../services/plays';
import { PlayDayDetails } from './PlayDayItem';
import { canCallForReplacement, ReplacementOfferButton, ReplacementOfferModal } from './ReplacementOfferButton';

type Props = {
  /** Selected day (YYYY-MM-DD) or null when no day is selected. */
  date: string | null;
  /** The plays of the selected day. */
  plays: Play[];
};

/** Details of the selected day under the Month calendar: every play with players, replacements and "+". */
export function PlayDaySection({ date, plays }: Props) {
  const playTexts = usePlayTexts();
  const offerTexts = useOfferTexts();
  const [offerFor, setOfferFor] = useState<Play | null>(null);
  const [saved, setSaved] = useState(false);

  const sorted = [...plays].sort(
    (a, b) => a.startTime.localeCompare(b.startTime) || a.endTime.localeCompare(b.endTime),
  );

  return (
    <View testID="day-section" style={styles.section}>
      {date === null ? <Text style={styles.body}>{playTexts.selectDayHint}</Text> : null}
      {date !== null && sorted.length === 0 ? <Text style={styles.body}>{playTexts.emptyDay}</Text> : null}

      {saved ? (
        <Text accessibilityRole="alert" style={styles.success}>
          {offerTexts.saved}
        </Text>
      ) : null}

      {sorted.map((play, index) => (
        <View key={`${play.teamId}-${index}`} testID={`section-play-${play.teamId}`} style={styles.card}>
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={styles.place}>{play.place}</Text>
              <Text style={styles.body}>{`${playTexts.court} ${play.court}`}</Text>
              <Text style={styles.body}>{`${play.startTime} - ${play.endTime}`}</Text>
            </View>
            {canCallForReplacement(play) ? (
              <ReplacementOfferButton
                onPress={() => {
                  setSaved(false);
                  setOfferFor(play);
                }}
              />
            ) : null}
          </View>
          <PlayDayDetails play={play} />
        </View>
      ))}

      {offerFor ? (
        <ReplacementOfferModal
          play={offerFor}
          onSaved={() => {
            setOfferFor(null);
            setSaved(true);
          }}
          onCancel={() => setOfferFor(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  card: {
    backgroundColor: theme.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.inactiveTab,
    overflow: 'hidden',
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', padding: 12, gap: 8 },
  headerText: { flex: 1, gap: 2 },
  place: { fontSize: 18, fontWeight: '600', color: theme.text },
  body: { fontSize: 16, color: theme.text },
  success: { fontSize: 16, color: theme.text, fontWeight: '600' },
});
