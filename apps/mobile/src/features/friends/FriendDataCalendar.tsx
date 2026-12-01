import type { FriendSharedDay } from '@xiaotidu/contracts';
import { useMemo } from 'react';
import { Text, View } from 'react-native';

import { AppCard } from '../../components/AppCard';
import { createCalendarSurfaceStyles } from '../../components/calendar/calendarPresentation';
import { HistoryCalendar } from '../../components/calendar/HistoryCalendar';
import { useAppTheme } from '../../theme/themeProvider';
import { buildFriendCalendarMarkedDates, getFriendCalendarRange } from './friendDataCalendarPresentation';

export function FriendDataCalendar({
  days,
  onSelectDate,
  selectedDate,
}: {
  days: FriendSharedDay[];
  onSelectDate: (date: string) => void;
  selectedDate?: string;
}) {
  const { colors } = useAppTheme();
  const styles = createCalendarSurfaceStyles(colors);
  const range = useMemo(() => getFriendCalendarRange(days), [days]);
  const markedDates = useMemo(
    () => buildFriendCalendarMarkedDates(days, colors, selectedDate),
    [colors, days, selectedDate],
  );
  if (!range) return null;

  return (
    <AppCard style={styles.calendarCard}>
      <HistoryCalendar
        markedDates={markedDates}
        onSelectDate={onSelectDate}
        range={range}
        selectedDate={selectedDate}
        testID="friend-data-calendar"
      />
      <View style={styles.calendarLegend}>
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
