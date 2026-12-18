import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { theme } from '../constants/theme';
import { useOfferTexts, usePlayTexts } from '../hooks/useLanguage';
import { isPastDay } from '../lib/offerValidation';
import type { Play } from '../services/plays';
import { PlayDayDetails } from './PlayDayItem';
import { ReplacementOfferForm } from './ReplacementOfferForm';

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
            {!play.asReplacement && !isPastDay(play.date) ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={offerTexts.callButton}
                onPress={() => {
                  setSaved(false);
                  setOfferFor(play);
                }}
                style={styles.plus}
              >
                <Ionicons name="swap-horizontal" size={28} color={theme.white} />
                <View style={styles.badge}>
                  <Text style={styles.plusText}>+</Text>
                </View>
              </Pressable>
            ) : null}
          </View>
          <PlayDayDetails play={play} />
        </View>
      ))}

      {offerFor ? (
        <Modal transparent animationType="fade" onRequestClose={() => setOfferFor(null)}>
          <View style={styles.backdrop}>
            <View style={styles.formCard}>
              <Text style={styles.body}>
                {`${offerFor.place} ${offerFor.court}, ${offerFor.startTime} - ${offerFor.endTime}`}
              </Text>
              <ReplacementOfferForm
                teamId={offerFor.teamId}
                date={offerFor.date}
                onSaved={() => {
                  setOfferFor(null);
                  setSaved(true);
                }}
                onCancel={() => setOfferFor(null)}
              />
            </View>
          </View>
        </Modal>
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
  plus: {
    backgroundColor: theme.blue,
    borderRadius: 8,
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: 0,
    right: 0,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: theme.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusText: { color: theme.white, fontSize: 14, fontWeight: '700', lineHeight: 16 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
  formCard: { backgroundColor: theme.white, borderRadius: 12, padding: 20, gap: 12, maxHeight: '90%' },
});
