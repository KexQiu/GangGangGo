import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Calendar } from 'react-native-calendars';

import { AppSheet } from '../../../components/AppSheet';
import { createCalendarListTheme } from '../../../components/calendar/calendarPresentation';
import { buildLocalDateRange } from '../../../storage/dateRange';
import { useAppTheme } from '../../../theme/themeProvider';
import { getLocalDateKey } from '../../habits/habitLogic';
import type { ObservationMoment } from '../manualObservationTime';
import { createToiletRecordFormStyles } from '../styles/toiletRecordFormStyles';

export function ObservationMomentFields({
  value,
  onChange,
}: {
  value: ObservationMoment;
  onChange: (value: ObservationMoment) => void;
}) {
  const { colors } = useAppTheme();
  const styles = createToiletRecordFormStyles(colors);
  const [open, setOpen] = useState(false);
  const range = buildLocalDateRange(90);
  return (
    <View style={{ gap: 6, marginBottom: 16 }}>
      <Text style={styles.choiceLabel}>发生日期</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`修改发生日期，${value.date}`}
        onPress={() => setOpen(true)}
        style={styles.durationEditButton}
      >
        <Text style={styles.durationEditText}>{value.date}</Text>
      </Pressable>
      <Text style={styles.choiceLabel}>大致时间（选填）</Text>
      <TextInput
        accessibilityLabel="大致发生时间"
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="仅记日期，或填写如 08:30"
        placeholderTextColor={colors.textSubtle}
        maxLength={5}
        onChangeText={(time) => onChange({ ...value, time })}
        style={styles.observationTimeInput}
        value={value.time}
      />
      <AppSheet accessibilityLabel="关闭日期选择" onClose={() => setOpen(false)} title="选择发生日期" visible={open}>
        <Calendar
          current={value.date}
          minDate={range.fromDate}
          maxDate={getLocalDateKey()}
          disableAllTouchEventsForDisabledDays
          firstDay={1}
          hideExtraDays
          monthFormat="yyyy年 M月"
          markedDates={{
            [value.date]: {
              selected: true,
              selectedColor: colors.primary,
              selectedTextColor: colors.primaryForeground,
            },
          }}
          theme={createCalendarListTheme(colors)}
          onDayPress={(day) => {
            onChange({ ...value, date: day.dateString });
            setOpen(false);
          }}
        />
      </AppSheet>
    </View>
  );
}
