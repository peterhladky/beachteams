import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';

import { theme } from '../constants/theme';
import { usePlayTexts } from '../hooks/useLanguage';
import type { PlayCalendarState } from '../hooks/usePlayCalendar';
import { sortPlays } from '../lib/calendarGrid';
import { PlayDayItem } from './PlayDayItem';

type Props = {
  /** The shown day as `YYYY-MM-DD`. */
  date: string;
  state: PlayCalendarState;
  onRetry: () => void;
  onShiftDay: (delta: number) => void;
};

/** The plays of one day in time order; tapping a play expands it inline (one at a time). */
export function PlayDayView({ date, state, onRetry, onShiftDay }: Props) {
  const playTexts = usePlayTexts();
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const plays = useMemo(
    () => (state.status === 'ready' ? sortPlays(state.plays.filter((p) => p.date === date)) : []),
    [state, date],
  );

  const [y, m, d] = date.split('-').map(Number);
  const weekday = playTexts.weekdays[(new Date(y, m - 1, d).getDay() + 6) % 7];
  const title = `${weekday}, ${d} ${playTexts.months[m - 1]} ${y}`;

  const step = useCallback(
    (delta: number) => {
      setExpandedKey(null);
      onShiftDay(delta);
    },
    [onShiftDay],
  );

  // Swipe left = next day, swipe right = previous day (same thresholds as the month swipe).
  const swipe = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) =>
          Math.abs(g.dx) > 20 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
        onPanResponderRelease: (_e, g) => {
          if (g.dx <= -50) step(1);
          else if (g.dx >= 50) step(-1);
        },
      }),
    [step],
  );

  return (
    <View testID="day-view" style={styles.container} {...swipe.panHandlers}>
      <View style={styles.dayRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={playTexts.previousDay}
          onPress={() => step(-1)}
          style={styles.navButton}
        >
          <Text style={styles.buttonText}>{'‹'}</Text>
        </Pressable>
        <Text testID="day-title" accessibilityRole="header" style={styles.dayTitle}>
          {title}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={playTexts.nextDay}
          onPress={() => step(1)}
          style={styles.navButton}
        >
          <Text style={styles.buttonText}>{'›'}</Text>
        </Pressable>
      </View>

      {state.status === 'loading' ? (
        <ActivityIndicator accessibilityLabel={playTexts.loading} color={theme.blue} />
      ) : null}

      {state.status === 'error' ? (
        <View style={styles.block}>
          <Text testID="plays-error" accessibilityRole="alert" style={styles.error}>
            {playTexts.loadError}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={playTexts.tryAgain}
            onPress={onRetry}
            style={styles.button}
          >
            <Text style={styles.buttonText}>{playTexts.tryAgain}</Text>
          </Pressable>
        </View>
      ) : null}

      {state.status === 'ready' && plays.length === 0 ? (
        <View testID="day-empty">
          <Text style={styles.body}>{playTexts.emptyDay}</Text>
        </View>
      ) : null}

      {plays.map((play, index) => {
        const key = `${play.teamId}-${index}`;
        return (
          <PlayDayItem
            key={key}
            play={play}
            expanded={expandedKey === key}
            onToggle={() => setExpandedKey(expandedKey === key ? null : key)}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12 },
  dayRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  dayTitle: { fontSize: 20, fontWeight: '600', color: theme.text, flexShrink: 1, textAlign: 'center' },
  navButton: {
    backgroundColor: theme.blue,
    borderRadius: 8,
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  block: { gap: 8 },
  body: { fontSize: 16, color: theme.text },
  error: { fontSize: 16, color: '#B00020' },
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
