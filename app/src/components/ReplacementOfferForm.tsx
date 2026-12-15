import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { theme } from '../constants/theme';
import { useOfferTexts, usePlayTexts } from '../hooks/useLanguage';
import { playerKey, useReplacementOffer } from '../hooks/useReplacementOffer';

type Props = { teamId: string; date: string; onSaved: () => void; onCancel: () => void };

type RowProps = {
  label: string;
  tags: string[];
  checked: boolean;
  disabled?: boolean;
  note?: string;
  onPress: () => void;
};

/** One selectable person. Selection is shown with a text mark as well as with colour. */
function PersonRow({ label, tags, checked, disabled = false, note, onPress }: RowProps) {
  const offerTexts = useOfferTexts();
  const tagText = tags.map((tag) => `(${tag})`).join(' ');
  const accessibleName = [label, tagText, note].filter(Boolean).join(' ');
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={accessibleName}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.row, checked ? styles.rowChecked : null, disabled ? styles.rowDisabled : null]}
    >
      <Text style={styles.mark}>{checked ? '[x]' : '[ ]'}</Text>
      <View style={styles.rowText}>
        <Text style={styles.body}>{label}</Text>
        {tagText ? <Text style={styles.tag}>{tagText}</Text> : null}
        {checked ? <Text style={styles.tag}>{offerTexts.selected}</Text> : null}
        {note ? <Text style={styles.tag}>{note}</Text> : null}
      </View>
    </Pressable>
  );
}

/** Offer form shown inside the play pop-up. Mounted only while it is open, so it always starts empty. */
export function ReplacementOfferForm({ teamId, date, onSaved, onCancel }: Props) {
  const offerTexts = useOfferTexts();
  const playTexts = usePlayTexts();
  const form = useReplacementOffer(teamId, date, onSaved);
  const { state } = form;

  return (
    <View style={styles.container}>
      <Text accessibilityRole="header" style={styles.title}>
        {offerTexts.formTitle}
      </Text>

      <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
        {state.status === 'loading' ? (
          <ActivityIndicator accessibilityLabel={offerTexts.loading} color={theme.blue} />
        ) : null}

        {state.status === 'error' ? (
          <View style={styles.block}>
            <Text accessibilityRole="alert" style={styles.error}>
              {offerTexts.loadError}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={offerTexts.tryAgain}
              onPress={form.retry}
              style={styles.button}
            >
              <Text style={styles.buttonText}>{offerTexts.tryAgain}</Text>
            </Pressable>
          </View>
        ) : null}

        {state.status === 'ready' ? (
          <>
            <Text accessibilityRole="header" style={styles.heading}>
              {offerTexts.playersHeading}
            </Text>
            {state.players.map((player) => (
              <PersonRow
                key={playerKey(player)}
                label={player.name}
                tags={[
                  ...(player.isOwner ? [playTexts.owner] : []),
                  ...(player.externalId ? [playTexts.external] : []),
                  ...(player.isMe ? [offerTexts.you] : []),
                ]}
                checked={!player.inOffer && form.selectedPlayers.has(playerKey(player))}
                disabled={player.inOffer}
                note={player.inOffer ? offerTexts.alreadyInOffer : undefined}
                onPress={() => form.togglePlayer(player)}
              />
            ))}

            <Text accessibilityRole="header" style={styles.heading}>
              {offerTexts.chargeHeading}
            </Text>
            <TextInput
              accessibilityLabel={offerTexts.chargeLabel}
              value={form.chargeText}
              onChangeText={form.setChargeText}
              keyboardType="decimal-pad"
              style={styles.input}
            />

            <Text accessibilityRole="header" style={styles.heading}>
              {offerTexts.recipientsHeading}
            </Text>
            <Text style={styles.tag}>{offerTexts.recipientsHint}</Text>
            {state.candidates.length === 0 ? <Text style={styles.body}>{offerTexts.noCandidates}</Text> : null}
            {state.candidates.map((candidate) => (
              <PersonRow
                key={candidate.id}
                label={candidate.username}
                tags={[]}
                checked={form.selectedRecipients.has(candidate.id)}
                onPress={() => form.toggleRecipient(candidate.id)}
              />
            ))}
          </>
        ) : null}
      </ScrollView>

      {form.message ? (
        <View accessible accessibilityRole="alert">
          <Text style={styles.error}>{form.message}</Text>
        </View>
      ) : null}

      {state.status === 'ready' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={offerTexts.save}
          accessibilityState={{ busy: form.saving }}
          onPress={() => void form.submit()}
          style={styles.button}
        >
          <Text style={styles.buttonText}>{offerTexts.save}</Text>
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={offerTexts.cancel}
        onPress={onCancel}
        style={styles.button}
      >
        <Text style={styles.buttonText}>{offerTexts.cancel}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12, flexShrink: 1 },
  title: { fontSize: 20, fontWeight: '600', color: theme.text },
  heading: { fontSize: 16, fontWeight: '600', color: theme.text, marginTop: 4 },
  list: { flexGrow: 0 },
  listContent: { gap: 8 },
  block: { gap: 8 },
  row: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    minHeight: 48,
    borderWidth: 1,
    borderColor: theme.inactiveTab,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  rowChecked: { backgroundColor: '#EAF0FB', borderColor: theme.blue },
  rowDisabled: { opacity: 0.6 },
  rowText: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'baseline' },
  mark: { fontSize: 16, color: theme.text },
  body: { fontSize: 16, color: theme.text },
  tag: { fontSize: 14, color: theme.text },
  error: { fontSize: 16, color: '#B00020' },
  input: {
    borderWidth: 1,
    borderColor: theme.inactiveTab,
    borderRadius: 8,
    minHeight: 48,
    paddingHorizontal: 12,
    fontSize: 16,
    color: theme.text,
  },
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
