import { Ionicons } from '@expo/vector-icons';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { theme } from '../constants/theme';
import { useOfferTexts } from '../hooks/useLanguage';
import { isPastDay } from '../lib/offerValidation';
import type { Play } from '../services/plays';
import { ReplacementOfferForm } from './ReplacementOfferForm';

/** Plays on today or later where I am not only the replacement player can call for a replacement. */
export const canCallForReplacement = (play: Play): boolean => !play.asReplacement && !isPastDay(play.date);

/** The small "+" button next to a play (one implementation for the Month and Day tabs). */
export function ReplacementOfferButton({ onPress }: { onPress: () => void }) {
  const offerTexts = useOfferTexts();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={offerTexts.callButton}
      onPress={onPress}
      style={styles.plus}
    >
      <Ionicons name="swap-horizontal" size={28} color={theme.white} />
      <View style={styles.badge}>
        <Text style={styles.plusText}>+</Text>
      </View>
    </Pressable>
  );
}

type ModalProps = { play: Play; onSaved: () => void; onCancel: () => void };

/** The replacement offer form of one play in a pop-up. */
export function ReplacementOfferModal({ play, onSaved, onCancel }: ModalProps) {
  return (
    <Modal transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.formCard}>
          <Text style={styles.body}>{`${play.place} ${play.court}, ${play.startTime} - ${play.endTime}`}</Text>
          <ReplacementOfferForm teamId={play.teamId} date={play.date} onSaved={onSaved} onCancel={onCancel} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  body: { fontSize: 16, color: theme.text },
  plus: {
    backgroundColor: theme.primary,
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
