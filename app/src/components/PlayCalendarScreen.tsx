import { useIsFocused } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { playTexts } from '../constants/playTexts';
import { theme } from '../constants/theme';
import { usePlayCalendar } from '../hooks/usePlayCalendar';
import { buildMonthGrid } from '../lib/calendarGrid';
import type { Play } from '../services/plays';
import { PlayPlayersModal } from './PlayPlayersModal';

const pad = (n: number) => String(n).padStart(2, '0');

export function PlayCalendarScreen() {
  // Tab screens stay mounted when you leave them; only the focused one renders its content.
  const focused = useIsFocused();
  const { month, state, retry, previous, next } = usePlayCalendar();
  const [selected, setSelected] = useState<Play | null>(null);

  const grid = useMemo(() => buildMonthGrid(month.year, month.month, new Date()), [month]);
  const playsByDate = useMemo(() => {
    const map = new Map<string, Play[]>();
    if (state.status === 'ready') {
      for (const play of state.plays) map.set(play.date, [...(map.get(play.date) ?? []), play]);
    }
    return map;
  }, [state]);

  if (!focused) return null;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={styles.title}>
          {playTexts.title}
        </Text>

        <View style={styles.monthRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={playTexts.previousMonth}
            onPress={previous}
            style={styles.navButton}
          >
            <Text style={styles.buttonText}>{'‹'}</Text>
          </Pressable>
          <Text testID="month-title" accessibilityRole="header" style={styles.monthTitle}>
            {`${playTexts.months[month.month - 1]} ${month.year}`}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={playTexts.nextMonth}
            onPress={next}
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
              onPress={retry}
              style={styles.button}
            >
              <Text style={styles.buttonText}>{playTexts.tryAgain}</Text>
            </Pressable>
          </View>
        ) : null}

        {state.status === 'ready' && state.plays.length === 0 ? (
          <Text testID="plays-empty" style={styles.body}>
            {playTexts.empty}
          </Text>
        ) : null}

        <View style={styles.weekRow}>
          {playTexts.weekdays.map((name) => (
            <View key={name} style={styles.cellBox}>
              <Text style={styles.weekday}>{name}</Text>
            </View>
          ))}
        </View>

        {grid.map((week, weekIndex) => (
          <View key={weekIndex} style={styles.weekRow}>
            {week.map((day, dayIndex) => {
              if (!day) return <View key={dayIndex} style={styles.cellBox} />;
              const date = `${month.year}-${pad(month.month)}-${pad(day.day)}`;
              return (
                <View
                  key={dayIndex}
                  testID={`day-${date}`}
                  style={[styles.cellBox, styles.dayCell, day.isToday ? styles.today : null]}
                >
                  <Text
                    accessibilityLabel={day.isToday ? `${day.day}, ${playTexts.today}` : undefined}
                    style={[styles.dayNumber, day.isToday ? styles.todayNumber : null]}
                  >
                    {day.day}
                  </Text>
                  {(playsByDate.get(date) ?? []).map((play, index) => (
                    <Pressable
                      key={`${play.teamId}-${index}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Play at ${play.place} court ${play.court}, ${play.startTime} to ${play.endTime}`}
                      onPress={() => setSelected(play)}
                      style={styles.play}
                    >
                      <Text style={styles.playText}>{`${play.place} ${play.court}`}</Text>
                      <Text style={styles.playText}>{play.startTime}</Text>
                      <Text style={styles.playText}>{play.endTime}</Text>
                    </Pressable>
                  ))}
                </View>
              );
            })}
          </View>
        ))}
      </ScrollView>

      {selected ? (
        <PlayPlayersModal
          teamId={selected.teamId}
          title={`${selected.place} ${selected.court}, ${selected.startTime} - ${selected.endTime}`}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.white },
  content: { padding: 12, gap: 8 },
  title: { fontSize: 24, fontWeight: '600', color: theme.text },
  body: { fontSize: 16, color: theme.text },
  block: { gap: 8 },
  error: { fontSize: 16, color: '#B00020' },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  monthTitle: { fontSize: 20, fontWeight: '600', color: theme.text, flexShrink: 1, textAlign: 'center' },
  navButton: {
    backgroundColor: theme.blue,
    borderRadius: 8,
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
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
  weekRow: { flexDirection: 'row' },
  cellBox: { flex: 1, flexBasis: 0 },
  weekday: { fontSize: 12, fontWeight: '600', color: theme.text, textAlign: 'center' },
  dayCell: { minHeight: 64, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.inactiveTab, padding: 2, gap: 2 },
  today: { borderWidth: 2, borderColor: theme.blue },
  dayNumber: { fontSize: 12, color: theme.text },
  todayNumber: { fontWeight: '800', textDecorationLine: 'underline' },
  play: { backgroundColor: theme.blue, borderRadius: 4, padding: 2, minHeight: 24 },
  playText: { fontSize: 10, color: theme.white },
});
