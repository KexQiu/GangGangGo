import type { DailyActivitySummary } from '@xiaotidu/contracts';
import { useMemo } from 'react';
import { Text, View } from 'react-native';

import { AppCard } from '../../components/AppCard';
import { createCalendarSurfaceStyles } from '../../components/calendar/calendarPresentation';
import { HistoryCalendar } from '../../components/calendar/HistoryCalendar';
import { useAppTheme } from '../../theme/themeProvider';
import { getLocalDateKey } from '../habits/habitLogic';
import { buildDataCalendarMarkedDates, getDataCalendarRange } from './dataCalendarPresentation';

export function DailyDataCalendar({
  onSelectDate,
  selectedDate,
  summaries,
}: {
  onSelectDate: (date: string) => void;
  selectedDate: string;
  summaries: DailyActivitySummary[];
}) {
  const { colors } = useAppTheme();
  const calendarStyles = createCalendarSurfaceStyles(colors);
  const today = getLocalDateKey();
  const range = useMemo(() => getDataCalendarRange(summaries, today), [summaries, today]);
  const markedDates = useMemo(
    () => buildDataCalendarMarkedDates(summaries, colors, selectedDate),
    [colors, selectedDate, summaries],
  );
  return (
    <AppCard style={calendarStyles.calendarCard}>
      <HistoryCalendar
        markedDates={markedDates}
        onSelectDate={onSelectDate}
        range={range}
        selectedDate={selectedDate}
        testID="daily-data-calendar"
      />
      <View style={calendarStyles.calendarLegend}>
        <Legend color={colors.primary} label="菊花抬" />
        <Legend color={colors.info} label="小账本" />
        <Legend color={colors.warning} label="蹲会儿" />
        <Legend color={colors.text} label="排便有观察标记" />
      </View>
    </AppCard>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  const { colors } = useAppTheme();
  const styles = createCalendarSurfaceStyles(colors);
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}
