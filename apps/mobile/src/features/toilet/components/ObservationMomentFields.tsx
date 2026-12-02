import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Calendar } from 'react-native-calendars';

import { AppSheet } from '../../../components/AppSheet';
import { createCalendarListTheme } from '../../../components/calendar/calendarPresentation';
import { buildLocalDateRange } from '../../../storage/dateRange';
import { useAppTheme } from '../../../theme/themeProvider';
import { getLocalDateKey } from '../../habits/habitLogic';
import { possibleObservationTimes, type ObservationMoment } from '../manualObservationTime';
import { createToiletRecordFormStyles } from '../styles/toiletRecordFormStyles';

export function ObservationMomentFields({
  value,
  onChange,
  timerEnd = false,
}: {
  timerEnd?: boolean;
  value: ObservationMoment;
  onChange: (value: ObservationMoment) => void;
}) {
  const { colors } = useAppTheme();
  const styles = createToiletRecordFormStyles(colors);
  const [open, setOpen] = useState(false);
  const range = buildLocalDateRange(90);
  const clock = /^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?$/.exec(value.time.trim().replace(/：/g, ':'));
  const local = clock && new Date(`${value.date}T${clock[1]!.padStart(2, '0')}:${clock[2]}:00`);
  const choices = local && Number.isFinite(+local) ? possibleObservationTimes(local) : [];
  const selectedOffset = choices.find((date) => -date.getTimezoneOffset() === value.utcOffsetMinutes) ?? choices[0];
  const calendar = (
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
  );
  return (
    <View style={{ gap: 6, marginBottom: 16 }}>
      <Text style={styles.choiceLabel}>{timerEnd ? '实际结束日期' : '发生日期'}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${timerEnd ? '修改结束日期' : '修改发生日期'}，${value.date}`}
        onPress={() => setOpen(true)}
        style={styles.durationEditButton}
      >
        <Text style={styles.durationEditText}>{value.date}</Text>
      </Pressable>
      <Text style={styles.choiceLabel}>{timerEnd ? '实际结束时间' : '大致时间（选填）'}</Text>
      <TextInput
        accessibilityLabel={timerEnd ? '实际结束时间' : '大致发生时间'}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder={timerEnd ? '如 23:55 或 23:55:30' : '仅记日期，或填写如 08:30'}
        placeholderTextColor={colors.textSubtle}
        maxLength={timerEnd ? 8 : 5}
        onChangeText={(time) => onChange({ ...value, time })}
        style={styles.observationTimeInput}
        value={value.time}
      />
      {choices.length > 1 && (
        <View style={{ gap: 6 }}>
          <Text style={styles.helperText}>这天时钟回拨，同一时间出现了两次。请选择实际发生的那一次。</Text>
          {choices.map((date, index) => {
            const offset = -date.getTimezoneOffset();
            const label = `第${index + 1}次（UTC${offset >= 0 ? '+' : '-'}${Math.floor(Math.abs(offset) / 60)}:${String(Math.abs(offset) % 60).padStart(2, '0')}）`;
            return (
              <Pressable
                key={offset}
                accessibilityRole="button"
                accessibilityState={{ selected: +date === +selectedOffset! }}
                onPress={() => onChange({ ...value, utcOffsetMinutes: offset })}
                style={styles.durationEditButton}
              >
                <Text style={styles.durationEditText}>
                  {+date === +selectedOffset! ? '已选 · ' : ''}
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {timerEnd ? (
        open ? (
          calendar
        ) : null
      ) : (
        <AppSheet accessibilityLabel="关闭日期选择" onClose={() => setOpen(false)} title="选择发生日期" visible={open}>
          {calendar}
        </AppSheet>
      )}
    </View>
  );
}
