import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';

import { AppButton } from '../../../components/AppButton';
import { AppSheet } from '../../../components/AppSheet';
import { useAppTheme } from '../../../theme/themeProvider';
import type { ManualRecordTime } from '../manualObservationTime';
import { createToiletRecordFormStyles } from '../styles/toiletRecordFormStyles';
import { correctTimerEnd, getTimerEndMoment, timerSpanSeconds, type TimerRecordTime } from '../timerEndCorrection';
import { ObservationMomentFields } from './ObservationMomentFields';

export function TimerEndCorrectionSheet({
  record,
  onConfirm,
  onClose,
}: {
  record: TimerRecordTime;
  onConfirm: (occurrence: ManualRecordTime, durationSeconds: number) => void;
  onClose: () => void;
}) {
  const { colors } = useAppTheme();
  const styles = createToiletRecordFormStyles(colors);
  const [moment, setMoment] = useState(() => getTimerEndMoment(record.endedAt));
  const [minutes, setMinutes] = useState(String(Math.floor((record.durationSeconds ?? 0) / 60)));
  const [seconds, setSeconds] = useState(String((record.durationSeconds ?? 0) % 60));
  const [error, setError] = useState<string | null>(null);
  const needsDuration = record.durationSeconds !== timerSpanSeconds(record.startedAt, record.endedAt);
  const start = getTimerEndMoment(record.startedAt);

  function confirm() {
    try {
      if (needsDuration && (!/^\d+$/.test(minutes.trim()) || !/^\d{1,2}$/.test(seconds.trim()) || Number(seconds) > 59))
        throw new Error('分钟请填写非负整数，秒请填写 0 至 59。');
      const activeSeconds = needsDuration ? Number(minutes) * 60 + Number(seconds) : undefined;
      const result = correctTimerEnd(record, moment, activeSeconds);
      onConfirm(result.occurrence, result.durationSeconds);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '请核对输入。');
    }
  }

  return (
    <AppSheet
      visible
      title="更正计时结束时间"
      closeLabel="取消"
      accessibilityLabel="取消更正结束时间"
      onClose={onClose}
      footer={<AppButton onPress={confirm}>确认结束时间和时长</AppButton>}
    >
      <View style={{ gap: 10, paddingVertical: 8 }}>
        <Text style={styles.helperText}>
          开始于 {start.date} {start.time}。按设备当前时区填写实际离开的时间，记录会归到结束当天。
        </Text>
        <ObservationMomentFields timerEnd value={moment} onChange={setMoment} />
        {needsDuration ? (
          <>
            <Text style={styles.choiceLabel}>实际计时时长</Text>
            <Text style={styles.helperText}>原记录含暂停或手动调整。请核对实际计入的分钟和秒，扣除暂停时间。</Text>
            <Text style={styles.choiceLabel}>分钟</Text>
            <TextInput
              accessibilityLabel="实际计时分钟"
              keyboardType="number-pad"
              value={minutes}
              onChangeText={setMinutes}
              style={styles.observationTimeInput}
            />
            <Text style={styles.choiceLabel}>秒</Text>
            <TextInput
              accessibilityLabel="实际计时秒"
              keyboardType="number-pad"
              value={seconds}
              onChangeText={setSeconds}
              style={styles.observationTimeInput}
            />
          </>
        ) : (
          <Text style={styles.helperText}>时长会按开始时间和更正后的结束时间重新计算。</Text>
        )}
        {error ? (
          <Text accessibilityRole="alert" style={styles.formError}>
            {error}
          </Text>
        ) : null}
      </View>
    </AppSheet>
  );
}
