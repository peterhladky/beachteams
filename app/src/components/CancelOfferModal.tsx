import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { theme } from '../constants/theme';
import { useCancelOffer } from '../hooks/useCancelOffer';
import { useOfferTexts } from '../hooks/useLanguage';

type Props = { offerId: string; playerNames: string; onCancelled: () => void; onKeep: () => void };

/** "Cancel this offer?" with an optional note of up to 200 characters. */
export function CancelOfferModal({ offerId, playerNames, onCancelled, onKeep }: Props) {
  const offerTexts = useOfferTexts();
  const { note, setNote, busy, failed, submit } = useCancelOffer(offerId, onCancelled);
  return (
    <Modal transparent animationType="fade" onRequestClose={onKeep}>
      <View style={styles.backdrop}>
        <View testID="cancel-offer-modal" style={styles.card}>
          <Text accessibilityRole="header" style={styles.title}>
            {offerTexts.cancelTitle}
          </Text>
          {playerNames ? <Text style={styles.body}>{playerNames}</Text> : null}
          <TextInput
            accessibilityLabel={offerTexts.cancelNoteLabel}
            placeholder={offerTexts.cancelNoteLabel}
            value={note}
            onChangeText={setNote}
            maxLength={200}
            multiline
            style={styles.input}
          />
          {failed ? (
            <View accessible accessibilityRole="alert">
              <Text style={styles.error}>{offerTexts.cancelError}</Text>
            </View>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={offerTexts.cancelOffer}
            accessibilityState={{ disabled: busy }}
            onPress={() => void submit()}
            style={[styles.danger, busy ? styles.busy : null]}
          >
            <Text style={styles.buttonText}>{offerTexts.cancelOffer}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={offerTexts.keepOffer}
            onPress={onKeep}
            style={styles.keep}
          >
            <Text style={styles.keepText}>{offerTexts.keepOffer}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
  card: { backgroundColor: theme.white, borderRadius: 12, padding: 20, gap: 12, maxHeight: '90%' },
  title: { fontSize: 20, fontWeight: '700', color: theme.text },
  body: { fontSize: 16, color: theme.text },
  input: {
    borderWidth: 1,
    borderColor: theme.inactiveTab,
    borderRadius: 8,
    minHeight: 48,
    padding: 10,
    fontSize: 16,
    color: theme.text,
  },
  error: { fontSize: 16, color: '#B00020' },
  danger: {
    backgroundColor: '#B00020',
    borderRadius: 8,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  busy: { opacity: 0.5 },
  buttonText: { color: theme.white, fontSize: 16, fontWeight: '600', textAlign: 'center' },
  keep: {
    borderWidth: 1,
    borderColor: theme.primary,
    borderRadius: 8,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  keepText: { color: theme.primary, fontSize: 16, fontWeight: '600', textAlign: 'center' },
});
