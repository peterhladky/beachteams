import { useIsFocused } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { theme } from '../constants/theme';
import { useOfferTexts } from '../hooks/useLanguage';
import { useMyReplacementOffers } from '../hooks/useMyReplacementOffers';
import { ReplacementOfferCard } from './ReplacementOfferCard';

export function MyReplacementsScreen() {
  // Tab screens stay mounted when you leave them; only the focused one renders its content.
  const focused = useIsFocused();
  const offerTexts = useOfferTexts();
  const { state, retry, apply, withdraw, busyOfferId, notice } = useMyReplacementOffers();
  if (!focused) return null;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={styles.title}>
          {offerTexts.myReplacements}
        </Text>

        {state.status === 'loading' ? (
          <ActivityIndicator accessibilityLabel={offerTexts.offersLoading} color={theme.blue} />
        ) : null}

        {state.status === 'error' ? (
          <View style={styles.block}>
            <Text accessibilityRole="alert" style={styles.error}>
              {offerTexts.offersLoadError}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={offerTexts.tryAgain}
              onPress={retry}
              style={styles.button}
            >
              <Text style={styles.buttonText}>{offerTexts.tryAgain}</Text>
            </Pressable>
          </View>
        ) : null}

        {state.status === 'ready' && state.offers.length === 0 ? (
          <Text style={styles.body}>{offerTexts.offersEmpty}</Text>
        ) : null}

        {notice ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {notice}
          </Text>
        ) : null}

        {state.status === 'ready'
          ? state.offers.map((offer) => (
              <ReplacementOfferCard
                key={offer.id}
                offer={offer}
                busy={busyOfferId !== null}
                onApply={() => apply(offer)}
                onWithdraw={() => void withdraw(offer.id)}
              />
            ))
          : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.white },
  content: { padding: 20, gap: 12 },
  title: { fontSize: 24, fontWeight: '600', color: theme.text, textAlign: 'center' },
  body: { fontSize: 16, color: theme.text, textAlign: 'center' },
  block: { gap: 8 },
  error: { fontSize: 16, color: '#B00020', textAlign: 'center' },
  button: {
    backgroundColor: theme.primary,
    borderRadius: 8,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  buttonText: { color: theme.white, fontSize: 16, fontWeight: '600', textAlign: 'center' },
});
