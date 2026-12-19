import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ListRenderItem,
} from 'react-native';

import { theme } from '../constants/theme';
import { useOfferTexts, usePlayTexts } from '../hooks/useLanguage';
import { usePlayAgenda, type AgendaDay, type AgendaDirection } from '../hooks/usePlayAgenda';
import type { Play } from '../services/plays';
import { PlayAgendaDay } from './PlayAgendaDay';
import { ReplacementOfferModal } from './ReplacementOfferButton';

type Props = {
  /** First day of the agenda (`YYYY-MM-DD`): the selected day, or today. */
  startDate: string;
  /** Already loaded plays of the start month, if any. */
  seed: Play[] | null;
  /** Called with the day at the top while scrolling. */
  onTopDateChange: (date: string) => void;
};

const VIEWABILITY = { itemVisiblePercentThreshold: 1 };
const keyOf = (day: AgendaDay) => day.date;

/** The Day tab: month title, then a scrolling list of all days that loads earlier/later months on demand. */
export function PlayAgendaView({ startDate, seed, onTopDateChange }: Props) {
  const playTexts = usePlayTexts();
  const offerTexts = useOfferTexts();
  const { days, loading, error, topDate, setTopDate, loadEarlier, loadLater, retry } = usePlayAgenda(startDate, seed);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [offerFor, setOfferFor] = useState<Play | null>(null);
  const [saved, setSaved] = useState(false);
  const listRef = useRef<FlatList<AgendaDay>>(null);
  const positioned = useRef(false);
  // The days before the start day are rendered right away so the list can scroll to the start day.
  const [initialNumToRender] = useState(() => Number(startDate.slice(8)) + 4);

  const latestTop = useRef(onTopDateChange);
  useEffect(() => {
    latestTop.current = onTopDateChange;
  }, [onTopDateChange]);

  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: { item: AgendaDay }[] }) => {
      const first = viewableItems[0]?.item;
      if (!first) return;
      setTopDate(first.date);
      latestTop.current(first.date);
    },
    [setTopDate],
  );

  const positionOnStartDay = () => {
    if (positioned.current) return;
    const index = days.findIndex((day) => day.date === startDate);
    if (index < 0) return;
    positioned.current = true;
    if (index > 0) listRef.current?.scrollToIndex({ index, animated: false });
  };

  const [y, m] = topDate.split('-').map(Number);
  const title = `${playTexts.months[m - 1]} ${y}`;

  const edge = (direction: AgendaDirection) => (
    <View style={styles.edge}>
      {loading === direction ? <ActivityIndicator accessibilityLabel={playTexts.loading} color={theme.blue} /> : null}
      {error === direction ? (
        <View style={styles.block}>
          <Text testID="plays-error" accessibilityRole="alert" style={styles.error}>
            {playTexts.loadError}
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
    </View>
  );

  const renderItem: ListRenderItem<AgendaDay> = ({ item }) => (
    <PlayAgendaDay
      day={item}
      expandedKey={expandedKey}
      onToggle={(key) => setExpandedKey((current) => (current === key ? null : key))}
      onCallForReplacement={(play) => {
        setSaved(false);
        setOfferFor(play);
      }}
    />
  );

  return (
    <View testID="day-view" style={styles.container}>
      <Text testID="agenda-title" accessibilityRole="header" style={styles.title}>
        {title}
      </Text>

      {saved ? (
        <Text accessibilityRole="alert" style={styles.success}>
          {offerTexts.saved}
        </Text>
      ) : null}

      {days.length === 0 ? edge('initial') : null}

      {days.length > 0 ? (
        <FlatList
          ref={listRef}
          testID="agenda-list"
          data={days}
          extraData={expandedKey}
          keyExtractor={keyOf}
          renderItem={renderItem}
          initialNumToRender={initialNumToRender}
          onContentSizeChange={positionOnStartDay}
          onScrollToIndexFailed={(info) =>
            listRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: false })
          }
          onEndReached={loadLater}
          onEndReachedThreshold={0.5}
          onStartReached={loadEarlier}
          onStartReachedThreshold={0.5}
          maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={VIEWABILITY}
          ListHeaderComponent={edge('earlier')}
          ListFooterComponent={edge('later')}
          style={styles.list}
        />
      ) : null}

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
  container: { flex: 1, gap: 12 },
  title: { fontSize: 20, fontWeight: '600', color: theme.text, flexShrink: 1, textAlign: 'center' },
  list: { flex: 1 },
  edge: { gap: 8 },
  block: { gap: 8 },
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
