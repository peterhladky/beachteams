import { useIsFocused } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { theme } from '../constants/theme';
import { usePlayTexts } from '../hooks/useLanguage';
import { usePlayCalendar } from '../hooks/usePlayCalendar';
import { buildMonthGrid, toDateString } from '../lib/calendarGrid';
import { buildPlaceCodes, placeColor, placeKey } from '../lib/placeCode';
import type { Play } from '../services/plays';
import { PlayDaySection } from './PlayDaySection';
import { PlayAgendaView } from './PlayAgendaView';

const pad = (n: number) => String(n).padStart(2, '0');

export function PlayCalendarScreen() {
  // Tab screens stay mounted when you leave them; only the focused one renders its content.
  const focused = useIsFocused();
  const playTexts = usePlayTexts();
  const { month, state, selectedDate, retry, previous, next, selectDate, showMonthOf, loadIfStale } =
    usePlayCalendar();
  const [tab, setTab] = useState<'month' | 'day'>('month');
  const [agendaStart, setAgendaStart] = useState<{ date: string; seed: Play[] | null }>({ date: '', seed: null });

  const openDay = (date: string) => {
    // With nothing selected the agenda starts on today, whose month the Month tab may already have loaded.
    const [y, m] = date.split('-').map(Number);
    const reusable = selectedDate === null && state.status === 'ready' && y === month.year && m === month.month;
    setAgendaStart({ date, seed: reusable ? state.plays : null });
    selectDate(date);
    setTab('day');
  };

  const showMonthTab = () => {
    setTab('month');
    loadIfStale();
  };

  const grid = useMemo(() => buildMonthGrid(month.year, month.month, new Date()), [month]);
  const playsByDate = useMemo(() => {
    const map = new Map<string, Play[]>();
    if (state.status === 'ready') {
      for (const play of state.plays) map.set(play.date, [...(map.get(play.date) ?? []), play]);
    }
    return map;
  }, [state]);

  const codes = useMemo(
    () => buildPlaceCodes(state.status === 'ready' ? state.plays.map((play) => play.place) : []),
    [state],
  );

  // Swipe left = next month, swipe right = previous month.
  const swipe = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) =>
          Math.abs(g.dx) > 20 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
        onPanResponderRelease: (_e, g) => {
          if (g.dx <= -50) next();
          else if (g.dx >= 50) previous();
        },
      }),
    [previous, next],
  );

  if (!focused) return null;

  const header = (
    <>
      <Text accessibilityRole="header" style={styles.title}>
        {playTexts.title}
      </Text>

      <View accessibilityRole="tablist" style={styles.tabRow}>
        {(['month', 'day'] as const).map((id) => {
          const isSelected = tab === id;
          const label = id === 'month' ? playTexts.monthTab : playTexts.dayTab;
          return (
            <Pressable
              key={id}
              accessibilityRole="tab"
              accessibilityLabel={label}
              accessibilityState={{ selected: isSelected }}
              onPress={() => {
                if (isSelected) return;
                if (id === 'day') openDay(selectedDate ?? toDateString(new Date()));
                else showMonthTab();
              }}
              style={[styles.tab, isSelected ? styles.tabSelected : null]}
            >
              <Text style={[styles.tabText, isSelected ? styles.tabTextSelected : null]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
    </>
  );

  // The agenda is a list of its own: it must not sit inside the scroll view of the Month tab.
  if (tab === 'day') {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
        <View style={styles.dayContent}>
          {header}
          <PlayAgendaView startDate={agendaStart.date} seed={agendaStart.seed} onTopDateChange={showMonthOf} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} {...swipe.panHandlers}>
        {header}

        {tab === 'month' ? (
          <>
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

        <View style={styles.calendar}>
          <View style={styles.weekRow}>
            {playTexts.weekdays.map((name) => (
              <View key={name} style={[styles.cellBox, styles.headerCell]}>
                <Text numberOfLines={1} style={styles.weekday}>
                  {name}
                </Text>
              </View>
            ))}
          </View>

          {grid.map((week, weekIndex) => (
            <View key={weekIndex} style={styles.weekRow}>
              {week.map((day, dayIndex) => {
                if (!day) return <View key={dayIndex} style={[styles.cellBox, styles.dayCell, styles.emptyCell]} />;
                const date = `${month.year}-${pad(month.month)}-${pad(day.day)}`;
                return (
                  <View
                    key={dayIndex}
                    testID={`day-${date}`}
                    style={[styles.cellBox, styles.dayCell, day.isToday ? styles.today : null]}
                  >
                    <Pressable
                      testID={`day-select-${date}`}
                      accessibilityLabel={playTexts.selectDay(day.day)}
                      accessibilityState={{ selected: date === selectedDate }}
                      onPress={() => selectDate(date)}
                      style={[StyleSheet.absoluteFill, date === selectedDate ? styles.selectedCell : null]}
                    />
                    <View pointerEvents="none" style={styles.dayNumberBox}>
                      <Text
                        accessibilityLabel={day.isToday ? `${day.day}, ${playTexts.today}` : undefined}
                        style={[styles.dayNumber, day.isToday ? styles.todayNumber : null]}
                      >
                        {day.day}
                      </Text>
                    </View>
                    <View style={styles.blocks}>
                      {(playsByDate.get(date) ?? []).map((play, index) => (
                        <Pressable
                          key={`${play.teamId}-${index}`}
                          accessibilityRole="button"
                          accessibilityLabel={playTexts.entryLabel(play.place, play.court, play.startTime, play.endTime)}
                          onPress={() => selectDate(date)}
                          style={[styles.playBlock, { backgroundColor: placeColor(play.place) }]}
                        >
                          <Text numberOfLines={1} style={styles.blockText}>
                            {codes.get(placeKey(play.place)) ?? ''}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                );
              })}
            </View>
          ))}
        </View>

        {state.status === 'ready' ? (
          <PlayDaySection date={selectedDate} plays={selectedDate ? (playsByDate.get(selectedDate) ?? []) : []} />
        ) : null}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  // Container stays white (REQ-6 AC-5); the light tint is applied to the scroll area below.
  container: { flex: 1, backgroundColor: theme.white },
  scroll: { flex: 1, backgroundColor: '#EAF0FB' },
  // Extra top space keeps the calendar clear of the Expo Go settings button.
  content: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 8, paddingTop: 72, paddingBottom: 24, gap: 12 },
  dayContent: { flex: 1, backgroundColor: '#EAF0FB', paddingHorizontal: 8, paddingTop: 72, gap: 12 },
  calendar: {
    backgroundColor: theme.white,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: theme.inactiveTab,
  },
  title: { fontSize: 24, fontWeight: '600', color: theme.text },
  body: { fontSize: 16, color: theme.text },
  block: { gap: 8 },
  error: { fontSize: 16, color: '#B00020' },
  tabRow: { flexDirection: 'row', gap: 8 },
  tab: {
    flex: 1,
    minHeight: 48,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.primary,
    backgroundColor: theme.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabSelected: { backgroundColor: theme.primary },
  tabText: { fontSize: 16, fontWeight: '600', color: theme.primary },
  // Bolder text so the selected tab differs by more than colour.
  tabTextSelected: { color: theme.white, fontWeight: '800' },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  monthTitle: { fontSize: 20, fontWeight: '600', color: theme.text, flexShrink: 1, textAlign: 'center' },
  navButton: {
    backgroundColor: theme.primary,
    borderRadius: 8,
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  button: {
    backgroundColor: theme.primary,
    borderRadius: 8,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  buttonText: { color: theme.white, fontSize: 16, fontWeight: '600' },
  weekRow: { flexDirection: 'row' },
  // Equal flex columns with no intrinsic width: long text can never resize a day field.
  cellBox: { flex: 1, flexBasis: 0, minWidth: 0, overflow: 'hidden' },
  headerCell: { backgroundColor: theme.blue, paddingVertical: 8 },
  weekday: { fontSize: 12, fontWeight: '600', color: theme.white, textAlign: 'center' },
  // Every cell has the same right/bottom border and fixed height, so lines align week by week.
  dayCell: {
    height: 88,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: theme.inactiveTab,
    padding: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Selected day: thick border (not colour alone) on top of the aria-selected state.
  selectedCell: { borderWidth: 3, borderColor: theme.blue },
  dayNumberBox: { position: 'absolute', top: 2, left: 3 },
  blocks: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 2 },
  emptyCell: { backgroundColor: '#F5F7FC' },
  today: { backgroundColor: '#FFF6CC' },
  dayNumber: { fontSize: 12, color: theme.text },
  todayNumber: { fontWeight: '800', textDecorationLine: 'underline' },
  playBlock: {
    borderRadius: 4,
    minWidth: 24,
    minHeight: 24,
    paddingHorizontal: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  blockText: { fontSize: 11, fontWeight: '700', color: theme.white, textAlign: 'center' },
});
