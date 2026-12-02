import { formatTrainingEndReason } from '../training/trainingLogic';
import type { DailyActivitySummary } from '@xiaotidu/contracts';
import { ClipboardList } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

import { AppCard } from '../../components/AppCard';
import { AppButton } from '../../components/AppButton';
import { AppSheet } from '../../components/AppSheet';
import { useAppTheme } from '../../theme/themeProvider';
import { getHabitLevelStandard, habitStandards } from '../habits/habitStandards';
import { hasBowelRecordConflict } from '../habits/habitLogic';
import {
  getToiletStoolColorLabel,
  getToiletStoolShapeLabel,
  hasConflictingPainObservation,
} from '../toilet/toiletRecordLogic';
import type { ToiletSession } from '../toilet/toiletTypes';
import { getTrainingPreset } from '../training/presets';
import type { DailyDataDetails } from './dailyData';
import {
  buildDataTrendModel,
  formatMaxDuration,
  formatRecordedDuration,
  formatTrendAxisValue,
  formatTrendShortDate,
  formatTrendValue,
  getTrendSelectionIndex,
  shouldCaptureTrendGesture,
  trendChartFrame,
  trendMetricLabel,
  type TrendCategory,
  type TrendRange,
} from './dataTrendPresentation';
import { createDataStyles } from './styles/dataStyles';

export { DailyDataCalendar } from './DailyDataCalendar';

export type DailyDataDetailSection = 'toilet' | 'training' | 'habit';

const detailSectionLabels: Record<DailyDataDetailSection, string> = {
  habit: '小账本',
  toilet: '蹲会儿',
  training: '菊花抬',
};

export function TodayDataOverview({
  onOpenDetails,
  summary,
}: {
  onOpenDetails: (section: DailyDataDetailSection) => void;
  summary: DailyActivitySummary;
}) {
  const { colors } = useAppTheme();
  const styles = createDataStyles(colors);
  return (
    <AppCard muted style={styles.todayCard}>
      <View style={styles.todayTop}>
        <View style={styles.todayIcon}>
          <ClipboardList color={colors.primaryPressed} size={19} strokeWidth={2.4} />
        </View>
        <View>
          <Text style={styles.todayTitle}>今日总览</Text>
          <Text style={styles.todayDate}>{formatFullDate(summary.date)}</Text>
        </View>
      </View>
      <View style={styles.todayMetrics}>
        <Metric label="蹲会儿" onPress={() => onOpenDetails('toilet')} value={`${summary.toilet.sessionCount} 次`} />
        <Metric
          label="菊花抬"
          onPress={() => onOpenDetails('training')}
          value={`${summary.training.sessionCount} 条记录`}
        />
        <Metric label="小账本" onPress={() => onOpenDetails('habit')} value={`${summary.habit.completionCount}/4 项`} />
      </View>
    </AppCard>
  );
}

function Metric({ label, onPress, value }: { label: string; onPress: () => void; value: string }) {
  const { width, fontScale } = useWindowDimensions();
  const { colors } = useAppTheme();
  const styles = createDataStyles(colors);
  return (
    <Pressable
      accessibilityHint={`查看今天${label}的详情`}
      accessibilityLabel={`${label}，${value}`}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.metric,
        width / fontScale < 280 && styles.wideMetric,
        pressed && styles.metricPressed,
      ]}
    >
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </Pressable>
  );
}

export function DataTrendChart({
  onGestureActiveChange,
  onOpenDate,
  onSelectDate,
  selectedDate,
  summaries,
}: {
  onGestureActiveChange: (active: boolean) => void;
  onOpenDate: (date: string) => void;
  onSelectDate: (date: string) => void;
  selectedDate: string;
  summaries: DailyActivitySummary[];
}) {
  const { colors } = useAppTheme();
  const styles = createDataStyles(colors);
  const { fontScale } = useWindowDimensions();
  const [chartWidth, setChartWidth] = useState<number>(trendChartFrame.width);
  const showInlineAxes = fontScale < 1.5 && chartWidth >= 280;
  const chartLabelSize = (12 * fontScale * trendChartFrame.width) / Math.max(1, chartWidth);
  const [range, setRange] = useState<TrendRange>(7);
  const [category, setCategory] = useState<TrendCategory>('toilet');
  const [selected, setSelected] = useState(6);
  const chartRef = useRef<View>(null);
  const chartPageXRef = useRef(0);
  const widthRef = useRef(1);
  const selectedRef = useRef(selected);
  const gestureStartIndex = useRef(selected);
  selectedRef.current = selected;
  const model = useMemo(() => buildDataTrendModel(summaries, range, category), [category, range, summaries]);
  const selectedIndex = Math.max(0, Math.min(selected, model.points.length - 1));
  const selectedSummary = model.days[selectedIndex];
  const selectedPoint = model.points[selectedIndex];
  const valueLabel =
    category === 'toilet' && selectedSummary && selectedSummary.toilet.sessionCount > 0
      ? formatMaxDuration(selectedSummary.toilet)
      : formatTrendValue(selectedPoint?.rawValue ?? null, category);
  const updateSelection = useCallback(
    (x: number, commit = false) => {
      const index = getTrendSelectionIndex(x, widthRef.current, model.points.length);
      if (index !== selectedRef.current) {
        selectedRef.current = index;
        setSelected(index);
      }
      const date = model.days[index]?.date;
      if (commit && date) onSelectDate(date);
    },
    [model.days, model.points.length, onSelectDate],
  );
  const measureChartPosition = useCallback(() => {
    chartRef.current?.measureInWindow((x) => {
      chartPageXRef.current = x;
    });
  }, []);
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gestureState) => shouldCaptureTrendGesture(gestureState.dx, gestureState.dy),
        onMoveShouldSetPanResponderCapture: (_, gestureState) =>
          shouldCaptureTrendGesture(gestureState.dx, gestureState.dy),
        onPanResponderGrant: (_, gestureState) => {
          gestureStartIndex.current = selectedRef.current;
          onGestureActiveChange(true);
          updateSelection(gestureState.moveX - chartPageXRef.current);
        },
        onPanResponderMove: (_, gestureState) => updateSelection(gestureState.moveX - chartPageXRef.current),
        onPanResponderRelease: (_, gestureState) => {
          onGestureActiveChange(false);
          updateSelection(gestureState.moveX - chartPageXRef.current, true);
        },
        onPanResponderTerminate: () => {
          onGestureActiveChange(false);
          selectedRef.current = gestureStartIndex.current;
          setSelected(gestureStartIndex.current);
        },
        onPanResponderTerminationRequest: () => true,
        onShouldBlockNativeResponder: () => false,
      }),
    [onGestureActiveChange, updateSelection],
  );
  useEffect(() => () => onGestureActiveChange(false), [onGestureActiveChange]);
  useEffect(() => {
    const summaryIndex = summaries.findIndex((summary) => summary.date === selectedDate);
    if (summaryIndex < 0) return;
    const daysAgo = summaries.length - 1 - summaryIndex;
    const requiredRange: TrendRange = daysAgo < 7 ? 7 : daysAgo < 30 ? 30 : 90;
    if (requiredRange > range) setRange(requiredRange);
  }, [range, selectedDate, summaries]);
  useEffect(() => {
    const index = model.days.findIndex((summary) => summary.date === selectedDate);
    if (index < 0 || index === selectedRef.current) return;
    selectedRef.current = index;
    setSelected(index);
  }, [model.days, selectedDate]);
  const setChartRange = (next: TrendRange) => {
    const nextDays = summaries.slice(-next);
    const nextIndex = nextDays.findIndex((summary) => summary.date === selectedDate);
    const resolvedIndex = nextIndex >= 0 ? nextIndex : Math.max(0, nextDays.length - 1);
    const nextDate = nextDays[resolvedIndex]?.date;
    setRange(next);
    selectedRef.current = resolvedIndex;
    setSelected(resolvedIndex);
    if (nextDate) onSelectDate(nextDate);
  };
  return (
    <AppCard style={styles.chartCard}>
      <Segments
        items={[7, 30, 90] as TrendRange[]}
        label={(item) => `${item} 天`}
        onSelect={setChartRange}
        selected={range}
      />
      <View style={styles.categorySegments}>
        <Segments
          items={['training', 'habit', 'toilet'] as TrendCategory[]}
          label={(item) => ({ training: '菊花抬', habit: '小账本', toilet: '蹲会儿' })[item]}
          onSelect={(item) => {
            setCategory(item);
          }}
          selected={category}
        />
      </View>
      <View style={styles.chartValueRow}>
        <View style={styles.chartValueCopy}>
          <Text style={styles.chartValue}>{valueLabel}</Text>
          <Text style={styles.chartDate}>
            {selectedSummary ? `${formatFullDate(selectedSummary.date)} · ${trendMetricLabel(category)}` : '暂无记录'}
            {selectedPoint?.attention ? ' · 当天有观察标记' : ''}
          </Text>
        </View>
        {selectedSummary ? (
          <Pressable
            accessibilityLabel={`查看 ${formatFullDate(selectedSummary.date)} 的详情`}
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => onOpenDate(selectedSummary.date)}
            style={styles.chartDetailAction}
          >
            <Text style={styles.chartDetailActionText}>查看详情</Text>
          </Pressable>
        ) : null}
      </View>
      <View
        collapsable={false}
        onLayout={(event) => {
          widthRef.current = event.nativeEvent.layout.width;
          setChartWidth(widthRef.current);
          measureChartPosition();
        }}
        onTouchStart={measureChartPosition}
        ref={chartRef}
        style={styles.chartCanvas}
        {...panResponder.panHandlers}
      >
        <Pressable
          accessibilityActions={[
            { label: '前一天', name: 'decrement' },
            { label: '后一天', name: 'increment' },
          ]}
          accessibilityLabel={`${{ training: '菊花抬', habit: '小账本', toilet: '蹲会儿' }[category]}趋势图`}
          accessibilityRole="adjustable"
          accessibilityValue={{
            text: selectedSummary
              ? `${formatFullDate(selectedSummary.date)}，${valueLabel}${selectedPoint?.attention ? '，当天有观察标记' : ''}`
              : '暂无记录',
          }}
          onAccessibilityAction={(event) => {
            const action = event.nativeEvent.actionName;
            if (model.points.length === 0 || (action !== 'increment' && action !== 'decrement')) return;
            const offset = action === 'increment' ? 1 : -1;
            const next = Math.max(0, Math.min(model.points.length - 1, selectedRef.current + offset));
            selectedRef.current = next;
            setSelected(next);
            const date = model.days[next]?.date;
            if (date) onSelectDate(date);
          }}
          onPress={(event) => updateSelection(event.nativeEvent.locationX, true)}
          style={styles.chartPressTarget}
        >
          <Svg height="100%" viewBox={`0 0 ${trendChartFrame.width} ${trendChartFrame.height}`} width="100%">
            {model.yTicks.map((tick) => (
              <Line
                key={`grid-${tick.value}`}
                stroke={colors.border}
                strokeDasharray={tick.value === 0 ? undefined : '4 5'}
                strokeWidth="1"
                x1={trendChartFrame.plotLeft}
                x2={trendChartFrame.plotRight}
                y1={tick.y}
                y2={tick.y}
              />
            ))}
            {showInlineAxes &&
              model.yTicks.map((tick) => (
                <SvgText
                  fill={colors.textSubtle}
                  fontSize={chartLabelSize}
                  key={`y-label-${tick.value}`}
                  textAnchor="end"
                  x={trendChartFrame.plotLeft - 6}
                  y={tick.y + 3}
                >
                  {formatTrendAxisValue(tick.value, category)}
                </SvgText>
              ))}
            {category === 'toilet' ? (
              <>
                <Line
                  stroke={colors.warning}
                  strokeDasharray="5 4"
                  strokeWidth="1.5"
                  x1={trendChartFrame.plotLeft}
                  x2={trendChartFrame.plotRight}
                  y1={toiletReferenceY(model.yMax)}
                  y2={toiletReferenceY(model.yMax)}
                />
                {showInlineAxes ? (
                  <SvgText
                    fill={colors.warning}
                    fontSize={chartLabelSize}
                    fontWeight="700"
                    textAnchor="end"
                    x={trendChartFrame.plotRight}
                    y={toiletReferenceY(model.yMax) - 4}
                  >
                    10 分钟计时提醒
                  </SvgText>
                ) : null}
              </>
            ) : null}
            {model.paths.map((path, index) => (
              <Path
                d={path}
                fill="none"
                key={`path-${index}`}
                stroke={chartColor(colors, category)}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={range === 90 ? 2 : 3}
              />
            ))}
            {selectedPoint ? (
              <Line
                stroke={chartColor(colors, category)}
                strokeDasharray="3 4"
                strokeWidth="1"
                x1={selectedPoint.x}
                x2={selectedPoint.x}
                y1={trendChartFrame.plotTop}
                y2={trendChartFrame.plotBottom}
              />
            ) : null}
            {model.hasAnyRecord
              ? model.points.map((point, index) =>
                  point.rawY === null ? null : (
                    <Circle
                      cx={point.x}
                      cy={point.rawY}
                      fill={
                        index === selectedIndex ? chartPointColor(colors, category, point.attention) : colors.surface
                      }
                      key={index}
                      r={index === selectedIndex ? 5 : range === 90 ? 1.5 : range === 30 ? 2 : 2.5}
                      stroke={chartPointColor(colors, category, point.attention)}
                      strokeWidth={range === 90 && index !== selectedIndex ? 1.25 : 2}
                    />
                  ),
                )
              : null}
            {showInlineAxes &&
              model.xLabels.map((label) => (
                <SvgText
                  fill={colors.textSubtle}
                  fontSize={chartLabelSize}
                  key={`${label.date}-${label.index}`}
                  textAnchor={label.index === 0 ? 'start' : label.index === model.days.length - 1 ? 'end' : 'middle'}
                  x={label.x}
                  y={178}
                >
                  {formatTrendShortDate(label.date)}
                </SvgText>
              ))}
          </Svg>
          {!model.hasAnyRecord ? (
            <Text pointerEvents="none" style={styles.chartEmpty}>
              {category === 'toilet' && model.days.some((day) => day.toilet.sessionCount > 0)
                ? '这段时间的如厕记录暂无可显示的最长时长'
                : emptyTrendMessage(category)}
            </Text>
          ) : null}
        </Pressable>
      </View>
      {!showInlineAxes ? (
        <Text style={styles.sectionCaption}>
          日期：{model.days[0]?.date} 至 {model.days.at(-1)?.date}。纵轴刻度：
          {model.yTicks.map((tick) => formatTrendAxisValue(tick.value, category)).join('、')}。
          {category === 'toilet' ? '虚线标出 10 分钟计时提醒。' : ''}
        </Text>
      ) : null}
    </AppCard>
  );
}

function Segments<T extends string | number>({
  disabled = () => false,
  items,
  label,
  onSelect,
  selected,
}: {
  disabled?: (item: T) => boolean;
  items: T[];
  label: (item: T) => string;
  onSelect: (item: T) => void;
  selected: T;
}) {
  const { colors } = useAppTheme();
  const styles = createDataStyles(colors);
  return (
    <View style={styles.segments}>
      {items.map((item) => (
        <Pressable
          accessibilityRole="button"
          key={item}
          accessibilityState={{ selected: item === selected, disabled: disabled(item) }}
          disabled={disabled(item)}
          onPress={() => onSelect(item)}
          style={[
            styles.segment,
            item === selected ? styles.segmentActive : null,
            disabled(item) ? styles.segmentDisabled : null,
          ]}
        >
          <Text style={[styles.segmentText, item === selected ? styles.segmentTextActive : null]}>{label(item)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function DailyDataDetailModal({
  date,
  details,
  loading,
  error,
  onRetry,
  onClose,
  onEditToiletRecord,
  onAddToiletRecord,
  onEditHabits,
  today,
  section,
}: {
  date: string | null;
  details: DailyDataDetails | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onClose: () => void;
  onEditToiletRecord: (id: string) => void;
  onAddToiletRecord: (date: string) => void;
  onEditHabits: (date: string, item?: 'bowel') => void;
  today: string;
  section: DailyDataDetailSection | null;
}) {
  const { colors } = useAppTheme();
  const styles = createDataStyles(colors);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const lastPresentedDate = useRef(date);
  if (date) lastPresentedDate.current = date;
  const displayedDate = date ?? lastPresentedDate.current;

  useEffect(() => setExpandedId(null), [date, section]);

  if (!displayedDate) return null;
  return (
    <AppSheet
      accessibilityLabel="关闭日期详情"
      contentContainerStyle={styles.modalContent}
      maxHeight="82%"
      onClose={onClose}
      subtitle={section ? `${detailSectionLabels[section]} · 当天记录` : '训练、小账本与蹲会儿明细'}
      title={formatFullDate(displayedDate)}
      visible={Boolean(date)}
    >
      {date ? (
        <>
          {section === null || section === 'toilet' ? (
            <AppButton variant="secondary" onPress={() => onAddToiletRecord(date)}>
              补记这一天的排便观察
            </AppButton>
          ) : null}
          {section === null || section === 'habit' ? (
            <AppButton variant="secondary" onPress={() => onEditHabits(date)}>
              编辑这天的小账本
            </AppButton>
          ) : null}
          {loading && !details ? <Text style={styles.emptyText}>正在读取当天记录…</Text> : null}
          {error ? (
            <View style={styles.modalLoading}>
              <Text accessibilityLiveRegion="polite" style={{ color: colors.danger }}>
                {details ? '这次没能更新，先显示上次读到的记录。' : '没能读到这天的记录，可以再试一次。'}
              </Text>
              <AppButton variant="secondary" onPress={onRetry}>
                重新读取
              </AppButton>
            </View>
          ) : null}
          {details ? (
            <>
              <View style={styles.detailSummary}>
                <DetailSummaryMetric
                  color={colors.warning}
                  label="蹲会儿"
                  value={`${details.summary.toilet.sessionCount} 次`}
                />
                <DetailSummaryMetric
                  color={colors.primary}
                  label="菊花抬"
                  value={`${details.summary.training.sessionCount} 条记录`}
                />
                <DetailSummaryMetric
                  color={colors.info}
                  label="小账本"
                  value={`${details.summary.habit.completionCount}/4 项`}
                />
              </View>
              {section === null || section === 'toilet' ? (
                <ToiletDetails
                  details={details}
                  onEdit={onEditToiletRecord}
                  expandedId={expandedId}
                  onToggle={(id) => setExpandedId((current) => (current === id ? null : id))}
                />
              ) : null}
              {section === null || section === 'training' ? <TrainingDetails details={details} /> : null}
              {section === null || section === 'habit' ? (
                <HabitDetails details={details} isToday={date === today} onEditHabits={onEditHabits} />
              ) : null}
            </>
          ) : null}
        </>
      ) : null}
    </AppSheet>
  );
}

function ToiletDetails({
  details,
  expandedId,
  onToggle,
  onEdit,
}: {
  details: DailyDataDetails;
  expandedId: string | null;
  onToggle: (id: string) => void;
  onEdit: (id: string) => void;
}) {
  const { colors } = useAppTheme();
  const styles = createDataStyles(colors);
  return (
    <View style={styles.detailSection}>
      <Text style={styles.detailTitle}>蹲会儿明细</Text>
      {details.toiletSessions.length === 0 ? (
        <Text style={styles.emptyText}>当天没有蹲会儿记录</Text>
      ) : (
        details.toiletSessions.map((session) => (
          <ToiletDetailCard
            expanded={expandedId === session.id}
            key={session.id}
            onToggle={() => onToggle(session.id)}
            onEdit={() => onEdit(session.id)}
            session={session}
          />
        ))
      )}
    </View>
  );
}

function DetailSummaryMetric({ color, label, value }: { color: string; label: string; value: string }) {
  const { width, fontScale } = useWindowDimensions();
  const { colors } = useAppTheme();
  const styles = createDataStyles(colors);
  return (
    <View
      accessible
      accessibilityLabel={`${label}，${value}`}
      style={[styles.detailSummaryMetric, width / fontScale < 280 && styles.wideMetric]}
    >
      <View style={styles.detailSummaryLabelRow}>
        <View style={[styles.detailSummaryDot, { backgroundColor: color }]} />
        <Text style={styles.detailSummaryLabel}>{label}</Text>
      </View>
      <Text style={styles.detailSummaryValue}>{value}</Text>
    </View>
  );
}

function HabitDetails({
  details,
  isToday,
  onEditHabits,
}: {
  details: DailyDataDetails;
  isToday: boolean;
  onEditHabits: (date: string, item?: 'bowel') => void;
}) {
  const { colors } = useAppTheme();
  const styles = createDataStyles(colors);
  const { summary, toiletSessions } = details;
  const items = [
    ['water', summary.habit.water],
    ['fiber', summary.habit.fiber],
    ['movement', summary.habit.movement],
    ['bowel', summary.habit.bowel],
  ] as const;
  return (
    <View style={styles.detailSection}>
      <Text style={styles.detailTitle}>小账本细节</Text>
      {items.map(([key, value]) => (
        <View key={key} style={styles.detailRow}>
          <Text style={styles.detailRowLabel}>{key === 'water' && !isToday ? '饮水' : habitStandards[key].title}</Text>
          <Text style={styles.detailRowValue}>
            {value ? getHabitLevelStandard(key, value, isToday).label : '未记录'}
          </Text>
        </View>
      ))}
      {hasBowelRecordConflict(summary.habit.bowel, toiletSessions) ? (
        <>
          <Text style={styles.sectionCaption}>这天的排便观察记有“已排出”，请核对小账本里的排便记录。</Text>
          <AppButton variant="secondary" onPress={() => onEditHabits(summary.date, 'bowel')}>
            核对这天的排便情况
          </AppButton>
        </>
      ) : null}
    </View>
  );
}
function TrainingDetails({ details }: { details: DailyDataDetails }) {
  const { colors } = useAppTheme();
  const styles = createDataStyles(colors);
  return (
    <View style={styles.detailSection}>
      <Text style={styles.detailTitle}>训练记录</Text>
      {details.trainingSessions.length === 0 ? (
        <Text style={styles.emptyText}>当天没有训练记录</Text>
      ) : (
        details.trainingSessions.map((session) => (
          <View key={session.id} style={styles.trainingSessionCard}>
            <View style={styles.sessionHeader}>
              <Text numberOfLines={1} style={[styles.sessionTime, styles.trainingSessionTitle]}>
                {formatTime(session.endedAt)} · {getTrainingPreset(session.presetId).name}
              </Text>
              <View style={[styles.trainingStatus, session.isCompleted ? null : styles.trainingStatusIncomplete]}>
                <Text
                  style={[styles.trainingStatusText, session.isCompleted ? null : styles.trainingStatusTextIncomplete]}
                >
                  {session.isCompleted ? '已完成' : '未完成'}
                </Text>
              </View>
            </View>
            <Text style={styles.trainingSessionMeta}>
              {session.completedRepetitions} 次 · {formatRecordedDuration(session.durationSeconds)}
            </Text>
            <Text style={styles.trainingDiscomfort}>
              {formatTrainingEndReason(session.endReason)} ·{' '}
              {session.feedback === 'reported' ? '有不适反馈' : session.feedback === 'none' ? '无不适反馈' : '未反馈'}
            </Text>
            <Text style={styles.trainingDiscomfort}>
              收缩 {session.plan.contractSeconds} 秒 · 放松 {session.plan.relaxSeconds} 秒 · 计划{' '}
              {session.plan.repetitions} 次
            </Text>
          </View>
        ))
      )}
    </View>
  );
}
function ToiletDetailCard({
  expanded,
  onToggle,
  onEdit,
  session,
}: {
  expanded: boolean;
  onToggle: () => void;
  onEdit: () => void;
  session: ToiletSession;
}) {
  const { colors } = useAppTheme();
  const styles = createDataStyles(colors);
  const timeLabel = session.timePrecision === 'day' ? '仅记日期' : formatTime(session.endedAt);
  const painConflict = hasConflictingPainObservation(session);
  const labels = [
    session.outcome === 'passed' ? '已排出' : session.outcome === 'not_passed' ? '尝试但未排出' : null,
    !session.source && session.feeling === 'normal'
      ? '一般（旧版预选项）'
      : session.feeling
        ? feelingLabel(session.feeling)
        : null,
    getToiletStoolShapeLabel(session.stoolShape),
    getToiletStoolColorLabel(session.stoolColor),
    ...(session.signals ?? []).map((signal) => signal.label),
    session.discomfort
      ? '疼痛或不适'
      : session.source && session.discomfort === false && !painConflict
        ? '无疼痛或不适'
        : null,
    session.bleeding ? '便血或血迹' : session.source && session.bleeding === false ? '未见便血或血迹' : null,
  ].filter(Boolean) as string[];
  const content = (
    <>
      <View style={styles.sessionHeader}>
        <Text style={styles.sessionTime}>
          {timeLabel}
          {session.source === 'manual' ? ' · 补记' : ''}
        </Text>
        <Text style={styles.sessionDuration}>{formatRecordedDuration(session.durationSeconds)}</Text>
      </View>
      <Text style={styles.sessionToggle}>
        {expanded ? '收起排便详情' : labels.length > 0 ? '展开排便详情' : '未填写排便详情'}
      </Text>
      {painConflict ? (
        <Text style={styles.sessionToggle}>
          {session.source
            ? '疼痛记录待确认。当时同时选了「腹痛」和「没有疼痛或不适」，可编辑核对。'
            : '旧版疼痛项未勾选，这条记录另有「腹痛」观察。记得当时情况时可编辑确认。'}
        </Text>
      ) : null}
      {expanded && labels.length > 0 ? (
        <View style={styles.detailChips}>
          {labels.map((label, index) => (
            <View key={`${label}-${index}`} style={styles.detailChip}>
              <Text style={styles.detailChipText}>{label}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </>
  );

  return (
    <View style={styles.sessionCard}>
      {labels.length ? (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={onToggle}>
          {content}
        </Pressable>
      ) : (
        <View>{content}</View>
      )}
      <AppButton onPress={onEdit} variant="secondary" accessibilityLabel={`${timeLabel} 的记录，编辑或删除`}>
        编辑或删除
      </AppButton>
    </View>
  );
}

function chartColor(colors: ReturnType<typeof useAppTheme>['colors'], category: TrendCategory) {
  return category === 'training' ? colors.primary : category === 'habit' ? colors.info : colors.warning;
}
function chartPointColor(
  colors: ReturnType<typeof useAppTheme>['colors'],
  category: TrendCategory,
  attention: boolean,
) {
  return category === 'toilet' && attention ? colors.text : chartColor(colors, category);
}
function toiletReferenceY(yMax: number) {
  const ratio = Math.min(1, 10 / Math.max(1, yMax));
  return trendChartFrame.plotBottom - ratio * (trendChartFrame.plotBottom - trendChartFrame.plotTop);
}
function emptyTrendMessage(category: TrendCategory) {
  return category === 'training'
    ? '这段时间还没有训练记录'
    : category === 'habit'
      ? '这段时间还没有小账本记录'
      : '这段时间还没有蹲会儿记录';
}
function feelingLabel(value: NonNullable<ToiletSession['feeling']>) {
  return { difficult: '困难', normal: '一般', smooth: '顺畅' }[value];
}
function formatTime(value: string) {
  const date = new Date(value);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}
function formatFullDate(date: string) {
  const [year, month, day] = date.split('-');
  return `${Number(year)} 年 ${Number(month)} 月 ${Number(day)} 日`;
}
