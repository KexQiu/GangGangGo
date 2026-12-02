import type { DailyActivitySummary } from '@xiaotidu/contracts';
import { useIsFocused } from '@react-navigation/native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState, useSyncExternalStore } from 'react';
import { Text, View } from 'react-native';

import { PageHeader } from '../../../components/PageHeader';
import { AppCard } from '../../../components/AppCard';
import { AppButton } from '../../../components/AppButton';
import { authSessionContext } from '../../../api/sessionContext';
import { LocalReadResource } from '../../../storage/localReadResource';
import { useAuthStore } from '../../account/authStore';
import { Screen } from '../../../components/Screen';
import { useAppTheme } from '../../../theme/themeProvider';
import {
  type DailyDataDetailSection,
  DailyDataCalendar,
  DailyDataDetailModal,
  DataTrendChart,
  TodayDataOverview,
} from '../../data/DataDashboardSections';
import {
  type DailyDataDetails,
  emptyDailySummary,
  getDailyDataDetails,
  listDailyActivitySummaries,
} from '../../data/dailyData';
import { subscribeToLocalDataChanges } from '../../sync/localDataEvents';
import { useLocalDay } from '../../../navigation/useLocalDay';
import { createDataStyles } from '../../data/styles/dataStyles';
import { routes } from '../../../navigation/routes';

export default function TrendsScreen() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const [summaryReader] = useState(() => new LocalReadResource<DailyActivitySummary[]>());
  const [detailReader] = useState(() => new LocalReadResource<DailyDataDetails>());
  const summaryState = useSyncExternalStore(summaryReader.subscribe, summaryReader.getSnapshot);
  const detailState = useSyncExternalStore(detailReader.subscribe, detailReader.getSnapshot);
  const token = useAuthStore((state) => state.accessToken);
  const authLoading = useAuthStore((state) => state.isLoading || !state.hasHydrated);
  const todayKey = useLocalDay();
  const [selectedDate, setActiveDate] = useState<string | null>(null);
  const activeDate = selectedDate ?? todayKey;
  const [detailDate, setDetailDate] = useState<string | null>(null);
  const [detailSection, setDetailSection] = useState<DailyDataDetailSection | null>(null);
  const [trendGestureActive, setTrendGestureActive] = useState(false);
  const { colors } = useAppTheme();
  const styles = createDataStyles(colors);

  useFocusEffect(
    useCallback(() => {
      if (authLoading) {
        summaryReader.reset();
        detailReader.reset();
        setDetailDate(null);
        return;
      }
      const refresh = () => {
        void summaryReader.load(todayKey, () => listDailyActivitySummaries(90));
      };

      refresh();
      const unsubscribe = subscribeToLocalDataChanges(refresh);
      return () => {
        summaryReader.cancel();
        unsubscribe();
      };
      // 身份恢复及 token 更新后需要重新读取当前资料。
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [summaryReader, detailReader, token, authLoading, todayKey]),
  );

  useFocusEffect(
    useCallback(() => {
      if (!detailDate || authLoading) return;
      const refresh = () => {
        void detailReader.load(detailDate, () => getDailyDataDetails(detailDate));
      };
      refresh();
      const unsubscribe = subscribeToLocalDataChanges(refresh);
      return () => {
        detailReader.cancel();
        unsubscribe();
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [detailReader, detailDate, token, authLoading]),
  );

  const openDateDetails = (date: string, section: DailyDataDetailSection | null = null) => {
    setActiveDate(date);
    setDetailDate(date);
    setDetailSection(section);
  };
  const summaryCurrent =
    !authLoading &&
    summaryState.key === todayKey &&
    summaryState.generation !== null &&
    authSessionContext.isGenerationCurrent(summaryState.generation);
  const detailCurrent =
    !authLoading &&
    detailState.generation !== null &&
    authSessionContext.isGenerationCurrent(detailState.generation) &&
    detailState.key === detailDate;
  const summaries = summaryCurrent ? summaryState.data : null;
  const today = summaries?.at(-1) ?? emptyDailySummary(todayKey);
  const summaryError = summaryCurrent && summaryState.phase === 'error';
  let summaryNotice = summaries ? null : '正在读取记录…';
  if (summaryError) {
    summaryNotice = summaries ? '这次没能更新，先显示上次读到的记录。' : '这次没能读到记录，可以再试一次。';
  } else if (
    summaries?.every((item) => !item.toilet.sessionCount && !item.training.sessionCount && !item.habit.completionCount)
  ) {
    summaryNotice = '最近 90 天还没有记录。';
  }

  return (
    <Screen scrollEnabled={!trendGestureActive}>
      <PageHeader title="数据回看" />

      {summaryNotice ? (
        <AppCard>
          <Text accessibilityLiveRegion="polite" style={{ color: summaryError ? colors.danger : colors.textMuted }}>
            {summaryNotice}
          </Text>
          {summaryError ? (
            <AppButton
              variant="secondary"
              onPress={() => void summaryReader.load(todayKey, () => listDailyActivitySummaries(90))}
            >
              再试一次
            </AppButton>
          ) : null}
        </AppCard>
      ) : null}

      {summaries ? (
        <>
          <TodayDataOverview onOpenDetails={(section) => openDateDetails(today.date, section)} summary={today} />

          <View style={styles.sectionHeader}>
            <View style={styles.sectionCopy}>
              <Text style={styles.sectionTitle}>记录日历</Text>
              <Text style={styles.sectionCaption}>想看看哪天记了什么？点一下日期。</Text>
            </View>
            <View style={styles.privacyPill}>
              <Text style={styles.privacyPillText}>保留 90 天</Text>
            </View>
          </View>
          <DailyDataCalendar onSelectDate={openDateDetails} selectedDate={activeDate} summaries={summaries} />

          <View style={styles.sectionHeader}>
            <View style={styles.sectionCopy}>
              <Text style={styles.sectionTitle}>最近的变化</Text>
              <Text style={styles.sectionCaption}>左右滑动图表，可以查看每天的记录。</Text>
            </View>
          </View>
          <DataTrendChart
            onGestureActiveChange={setTrendGestureActive}
            onOpenDate={openDateDetails}
            onSelectDate={setActiveDate}
            selectedDate={activeDate}
            summaries={summaries}
          />
        </>
      ) : null}

      <DailyDataDetailModal
        key={authSessionContext.getGeneration()}
        date={isFocused && !authLoading ? detailDate : null}
        details={detailCurrent ? detailState.data : null}
        loading={!detailCurrent || detailState.phase === 'loading'}
        error={detailCurrent ? detailState.error : null}
        onRetry={() => {
          if (detailDate) void detailReader.load(detailDate, () => getDailyDataDetails(detailDate));
        }}
        onEditToiletRecord={(id) => {
          detailReader.reset();
          router.push(routes.toiletRecord(id));
        }}
        onAddToiletRecord={(date) => {
          detailReader.reset();
          router.push({ pathname: routes.toiletManual, params: { date } });
        }}
        onEditHabits={(date, item) => {
          detailReader.reset();
          router.push({ pathname: routes.habits, params: item ? { date, item } : { date } });
        }}
        today={todayKey}
        onClose={() => {
          detailReader.reset();
          setDetailDate(null);
          setDetailSection(null);
        }}
        section={detailSection}
      />
    </Screen>
  );
}
