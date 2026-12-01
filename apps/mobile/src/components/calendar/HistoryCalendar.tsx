import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, View, type ViewToken } from 'react-native';
import { Calendar, type CalendarProps } from 'react-native-calendars';

import { useAppTheme } from '../../theme/themeProvider';
import { createCalendarListTheme, createCalendarSurfaceStyles } from './calendarPresentation';
import { historyMonthIndex, historyMonths } from './historyMonths';

type HistoryCalendarProps = {
  markedDates: CalendarProps['markedDates'];
  onSelectDate: (date: string) => void;
  range: { minMonth: string; minDate: string; maxDate: string; pastScrollRange: number };
  selectedDate?: string;
  testID: string;
};

export function HistoryCalendar({ markedDates, onSelectDate, range, selectedDate, testID }: HistoryCalendarProps) {
  const { colors, reduceMotion, resolvedScheme } = useAppTheme();
  const styles = createCalendarSurfaceStyles(colors);
  const theme = useMemo(() => createCalendarListTheme(colors), [colors]);
  const [width, setWidth] = useState(0);
  const list = useRef<FlatList<string>>(null);
  const months = useMemo(
    () => historyMonths(range.minMonth, range.pastScrollRange),
    [range.minMonth, range.pastScrollRange],
  );
  const visibleMonth = useRef((selectedDate ?? range.maxDate).slice(0, 7));
  const lastSelection = useRef(selectedDate);
  const rememberPage = useCallback(({ viewableItems }: { viewableItems: ViewToken<string>[] }) => {
    if (viewableItems[0]) visibleMonth.current = viewableItems[0].item;
  }, []);
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 60 }).current;

  useEffect(() => {
    if (lastSelection.current === selectedDate) return;
    lastSelection.current = selectedDate;
    if (!selectedDate) return;
    const index = historyMonthIndex(months, selectedDate);
    if (months[index] !== visibleMonth.current) {
      visibleMonth.current = months[index];
      list.current?.scrollToIndex({ index, animated: !reduceMotion });
    }
  }, [months, selectedDate, reduceMotion]);

  return (
    <View onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))} style={styles.calendarViewport}>
      {width > 0 ? (
        <FlatList
          ref={list}
          key={`${width}-${months[0]}-${months.at(-1)}`}
          data={months}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={historyMonthIndex(months, visibleMonth.current)}
          getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
          keyExtractor={(month) => month}
          onViewableItemsChanged={rememberPage}
          viewabilityConfig={viewabilityConfig}
          style={styles.calendarList}
          testID={testID}
          renderItem={({ item, index }) => (
            <Calendar
              key={resolvedScheme}
              current={`${item}-01`}
              disableAllTouchEventsForDisabledDays
              disableArrowLeft={index === 0}
              disableArrowRight={index === months.length - 1}
              firstDay={1}
              hideExtraDays
              markedDates={markedDates}
              markingType="multi-dot"
              maxDate={range.maxDate}
              minDate={range.minDate}
              monthFormat="yyyy年 M月"
              onDayPress={(date) => onSelectDate(date.dateString)}
              onPressArrowLeft={() => {
                if (index > 0) list.current?.scrollToIndex({ index: index - 1, animated: !reduceMotion });
              }}
              onPressArrowRight={() => {
                if (index + 1 < months.length)
                  list.current?.scrollToIndex({ index: index + 1, animated: !reduceMotion });
              }}
              style={[styles.calendarMonth, { width }]}
              testID={`${testID}.${item}`}
              theme={theme}
            />
          )}
        />
      ) : (
        <View style={styles.calendarLoading} />
      )}
    </View>
  );
}
