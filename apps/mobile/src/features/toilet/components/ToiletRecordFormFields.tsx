import { AlertTriangle, Info, Smile } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, VirtualizedList, Text, View } from 'react-native';

import { AppButton } from '../../../components/AppButton';
import { AppCard } from '../../../components/AppCard';
import { AppSheet } from '../../../components/AppSheet';
import { useAppTheme } from '../../../theme/themeProvider';
import { DURATION_WHEEL_ROW_HEIGHT } from '../toiletRecordForm.constants';
import { formatToiletDuration } from '../toiletLogic';
import { createToiletRecordFormStyles } from '../styles/toiletRecordFormStyles';

export function QuickFeelingChoice({
  description,
  icon: Icon,
  onPress,
  selected,
  title,
}: {
  description: string;
  icon: typeof Smile;
  onPress: () => void;
  selected: boolean;
  title: string;
}) {
  const { colors } = useAppTheme();
  const styles = createToiletRecordFormStyles(colors);

  return (
    <Pressable
      accessibilityHint={description}
      accessibilityLabel={title}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.feelingChoice,
        selected ? styles.feelingChoiceSelected : null,
        pressed ? styles.pressed : null,
      ]}
    >
      <Icon color={selected ? colors.primaryPressed : colors.textMuted} size={22} strokeWidth={2.3} />
      <Text style={[styles.feelingChoiceText, selected ? styles.feelingChoiceTextSelected : null]}>{title}</Text>
    </Pressable>
  );
}

export function PrioritySignalChoice({
  description,
  onPress,
  selected,
  title,
}: {
  description: string;
  onPress: () => void;
  selected: boolean;
  title: string;
}) {
  const { colors } = useAppTheme();
  const styles = createToiletRecordFormStyles(colors);

  return (
    <Pressable
      accessibilityHint={description}
      accessibilityLabel={title}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.priorityChoice,
        selected ? styles.priorityChoiceSelected : null,
        pressed ? styles.pressed : null,
      ]}
    >
      <AlertTriangle color={selected ? colors.danger : colors.textMuted} size={19} strokeWidth={2.4} />
      <Text style={[styles.priorityChoiceTitle, selected ? styles.priorityChoiceTitleSelected : null]}>{title}</Text>
      <Text style={styles.priorityChoiceCaption}>{description}</Text>
    </Pressable>
  );
}

export function DurationPickerSheet({
  error,
  maxMinutes,
  minutes,
  onClose,
  onConfirm,
  onMinutesChange,
  onSecondsChange,
  seconds,
  visible,
}: {
  error: string | null;
  maxMinutes: number;
  minutes: number;
  onClose: () => void;
  onConfirm: (minutes: number, seconds: number) => void;
  onMinutesChange: (value: number) => void;
  onSecondsChange: (value: number) => void;
  seconds: number;
  visible: boolean;
}) {
  const { colors } = useAppTheme();
  const styles = createToiletRecordFormStyles(colors);
  const [previewMinutes, setPreviewMinutes] = useState(minutes);
  const [previewSeconds, setPreviewSeconds] = useState(seconds);

  useEffect(() => {
    if (visible) setPreviewMinutes(minutes);
  }, [minutes, visible]);
  useEffect(() => {
    if (visible) setPreviewSeconds(seconds);
  }, [seconds, visible]);

  return (
    <AppSheet
      accessibilityLabel="取消修改时长"
      closeLabel="取消"
      contentContainerStyle={styles.durationSheetContent}
      footer={<AppButton onPress={() => onConfirm(previewMinutes, previewSeconds)}>确认时长</AppButton>}
      onClose={onClose}
      scroll={false}
      subtitle="滑动滚轮，确认后才会更新记录。"
      title="调整时长"
      visible={visible}
    >
      <View style={styles.durationPickerReadout}>
        <Text style={styles.durationPickerValue}>{formatToiletDuration(previewMinutes * 60 + previewSeconds)}</Text>
      </View>
      <View style={styles.durationWheelRow}>
        <DurationWheel
          label="分钟"
          onChange={onMinutesChange}
          onPreviewChange={setPreviewMinutes}
          maximum={maxMinutes}
          value={minutes}
          visible={visible}
        />
        <DurationWheel
          label="秒"
          onChange={onSecondsChange}
          onPreviewChange={setPreviewSeconds}
          maximum={59}
          value={seconds}
          visible={visible}
        />
      </View>
      {error ? (
        <Text accessibilityLiveRegion="polite" style={styles.durationPickerError}>
          {error}
        </Text>
      ) : null}
    </AppSheet>
  );
}

function DurationWheel({
  label,
  onChange,
  onPreviewChange,
  maximum,
  value,
  visible,
}: {
  label: string;
  onChange: (value: number) => void;
  onPreviewChange: (value: number) => void;
  maximum: number;
  value: number;
  visible: boolean;
}) {
  const { colors } = useAppTheme();
  const styles = createToiletRecordFormStyles(colors);
  const scrollRef = useRef<VirtualizedList<number>>(null);
  const displayedValueRef = useRef(value);
  const [displayedValue, setDisplayedValue] = useState(value);

  useEffect(() => {
    if (!visible) return;

    displayedValueRef.current = value;
    setDisplayedValue(value);
    const animationFrame = requestAnimationFrame(() => {
      scrollRef.current?.scrollToOffset({ animated: false, offset: value * DURATION_WHEEL_ROW_HEIGHT });
    });

    return () => cancelAnimationFrame(animationFrame);
  }, [value, visible]);

  function getValueForOffset(offsetY: number): number {
    return Math.min(maximum, Math.max(0, Math.round(offsetY / DURATION_WHEEL_ROW_HEIGHT)));
  }

  function updatePreview(offsetY: number) {
    const nextValue = getValueForOffset(offsetY);
    if (nextValue === displayedValueRef.current) return;

    displayedValueRef.current = nextValue;
    setDisplayedValue(nextValue);
    onPreviewChange(nextValue);
  }

  function settleValue(offsetY: number) {
    const nextValue = getValueForOffset(offsetY);
    updatePreview(offsetY);
    if (nextValue !== value) onChange(nextValue);
  }

  function adjustBy(amount: number) {
    const nextValue = Math.min(maximum, Math.max(0, displayedValueRef.current + amount));
    displayedValueRef.current = nextValue;
    setDisplayedValue(nextValue);
    onPreviewChange(nextValue);
    onChange(nextValue);
  }

  return (
    <View style={styles.durationWheelColumn}>
      <Text style={styles.durationWheelLabel}>{label}</Text>
      <View
        accessible
        accessibilityActions={[
          { label: `增加${label}`, name: 'increment' },
          { label: `减少${label}`, name: 'decrement' },
        ]}
        accessibilityLabel={`${label}滚轮，当前 ${formatWheelValue(displayedValue)} ${label}`}
        accessibilityRole="adjustable"
        accessibilityValue={{
          max: maximum,
          min: 0,
          now: displayedValue,
          text: `${formatWheelValue(displayedValue)} ${label}`,
        }}
        onAccessibilityAction={({ nativeEvent }) => adjustBy(nativeEvent.actionName === 'increment' ? 1 : -1)}
        style={styles.durationWheelViewport}
      >
        <View pointerEvents="none" style={styles.durationWheelSelection} />
        <VirtualizedList<number>
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          data={maximum}
          getItem={(_, index) => index}
          getItemCount={(max: number) => max + 1}
          getItemLayout={(_, index) => ({
            index,
            length: DURATION_WHEEL_ROW_HEIGHT,
            offset: index * DURATION_WHEEL_ROW_HEIGHT,
          })}
          initialNumToRender={9}
          initialScrollIndex={value}
          keyExtractor={String}
          windowSize={3}
          bounces={false}
          contentContainerStyle={styles.durationWheelContent}
          decelerationRate="fast"
          onMomentumScrollEnd={({ nativeEvent }) => settleValue(nativeEvent.contentOffset.y)}
          onScroll={({ nativeEvent }) => updatePreview(nativeEvent.contentOffset.y)}
          onScrollEndDrag={({ nativeEvent }) => {
            if (Math.abs(nativeEvent.velocity?.y ?? 0) < 0.01) settleValue(nativeEvent.contentOffset.y);
          }}
          overScrollMode="never"
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          snapToAlignment="start"
          snapToInterval={DURATION_WHEEL_ROW_HEIGHT}
          ref={scrollRef}
          renderItem={({ item: option }) => (
            <View style={styles.durationWheelItem}>
              <Text
                style={[
                  styles.durationWheelValue,
                  option === displayedValue ? styles.durationWheelValueSelected : null,
                ]}
              >
                {formatWheelValue(option)}
              </Text>
            </View>
          )}
        />
      </View>
    </View>
  );
}

export function OptionalChoiceRow<T extends string>({
  label,
  onChange,
  options,
  value,
}: {
  label: string;
  onChange: (value: T | null) => void;
  options: Array<{ label: string; value: T }>;
  value: T | null;
}) {
  const { colors } = useAppTheme();
  const styles = createToiletRecordFormStyles(colors);

  return (
    <View>
      <Text style={styles.choiceLabel}>{label}</Text>
      <View style={styles.choiceGrid}>
        {options.map((option) => {
          const selected = value === option.value;
          return (
            <Pressable
              accessibilityLabel={`${label}${option.label}`}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              key={option.value}
              onPress={() => onChange(selected ? null : option.value)}
              style={({ pressed }) => [
                styles.choiceChip,
                selected ? styles.choiceChipSelected : null,
                pressed ? styles.pressed : null,
              ]}
            >
              <Text style={[styles.choiceChipText, selected ? styles.choiceChipTextSelected : null]}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function SignalChip({ label, onPress, selected }: { label: string; onPress: () => void; selected: boolean }) {
  const { colors } = useAppTheme();
  const styles = createToiletRecordFormStyles(colors);

  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.signalChip,
        selected ? styles.signalChipSelected : null,
        pressed ? styles.pressed : null,
      ]}
    >
      <Text style={[styles.signalChipText, selected ? styles.signalChipTextSelected : null]}>{label}</Text>
    </Pressable>
  );
}

export function SafetyCard({
  buttonLabel,
  onOpenSafety,
  text,
  tone,
}: {
  buttonLabel: string;
  onOpenSafety?: () => void;
  text: string;
  tone: 'danger' | 'info' | 'warning';
}) {
  const { colors } = useAppTheme();
  const styles = createToiletRecordFormStyles(colors);
  const Icon = tone === 'info' ? Info : AlertTriangle;
  const cardStyle = { danger: styles.safetyCardDanger, info: styles.safetyCardInfo, warning: styles.safetyCardWarning }[
    tone
  ];

  return (
    <AppCard style={[styles.safetyCard, cardStyle]}>
      <View style={styles.safetyHeader}>
        <Icon color={colors[tone]} size={22} strokeWidth={2.4} />
        <Text accessibilityLiveRegion="polite" style={styles.safetyText}>
          {text}
        </Text>
      </View>
      {onOpenSafety ? (
        <AppButton onPress={onOpenSafety} variant={tone === 'warning' ? 'warning' : 'secondary'}>
          {buttonLabel}
        </AppButton>
      ) : null}
    </AppCard>
  );
}

function formatWheelValue(value: number): string {
  return value.toString().padStart(2, '0');
}
