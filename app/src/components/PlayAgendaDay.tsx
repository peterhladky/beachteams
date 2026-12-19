import { StyleSheet, Text, View } from 'react-native';

import { theme } from '../constants/theme';
import { usePlayTexts } from '../hooks/useLanguage';
import type { AgendaDay } from '../hooks/usePlayAgenda';
import type { Play } from '../services/plays';
import { PlayDayItem } from './PlayDayItem';
import { canCallForReplacement, ReplacementOfferButton } from './ReplacementOfferButton';

type Props = {
  day: AgendaDay;
  /** Key of the one expanded play in the whole agenda, or null. */
  expandedKey: string | null;
  onToggle: (key: string) => void;
  onCallForReplacement: (play: Play) => void;
};

/** One day of the agenda: heading (weekday, day, month) and its plays, or the empty text. */
export function PlayAgendaDay({ day, expandedKey, onToggle, onCallForReplacement }: Props) {
  const playTexts = usePlayTexts();
  const [y, m, d] = day.date.split('-').map(Number);
  const weekday = playTexts.weekdaysLong[(new Date(y, m - 1, d).getDay() + 6) % 7];

  return (
    <View testID={`agenda-day-${day.date}`} style={styles.day}>
      <Text testID={`agenda-heading-${day.date}`} accessibilityRole="header" style={styles.heading}>
        {`${weekday}, ${d} ${playTexts.months[m - 1]}`}
      </Text>
      {day.plays.length === 0 ? <Text style={styles.body}>{playTexts.emptyAgendaDay}</Text> : null}
      {day.plays.map((play, index) => {
        const key = `${day.date}|${play.teamId}-${index}`;
        return (
          <PlayDayItem
            key={key}
            play={play}
            expanded={expandedKey === key}
            onToggle={() => onToggle(key)}
            action={
              canCallForReplacement(play) ? (
                <ReplacementOfferButton onPress={() => onCallForReplacement(play)} />
              ) : undefined
            }
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  day: { gap: 8, paddingBottom: 16 },
  heading: { fontSize: 18, fontWeight: '600', color: theme.text },
  body: { fontSize: 16, color: theme.text },
});
