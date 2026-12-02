import { useCallback, useState, useSyncExternalStore, type ComponentType } from 'react';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { SquatIcon } from '../../../components/icons/SquatIcon';
import type { AppIconProps } from '../../../components/icons/iconTypes';
import {
  AnimatedLevelIcon,
  HabitLevelSlider,
  SelectedStandardNote,
  habitLevelOptions,
} from '../sections/HabitLevelSections';
import { createStyles } from '../styles/habitsStyles';
import * as Haptics from 'expo-haptics';
import { Droplets, Footprints, Leaf, ListChecks } from 'lucide-react-native';
import { Text, View } from 'react-native';

import { showToast } from '../../../components/toast/AppToast';
import { useLocalDay } from '../../../navigation/useLocalDay';
import { useAuthStore } from '../../account/authStore';
import { HabitLoadingCard } from '../HabitLoadingCard';
import { AppCard } from '../../../components/AppCard';
import { AppButton } from '../../../components/AppButton';
import { AppTopBar } from '../../../components/AppTopBar';
import { PageHeader } from '../../../components/PageHeader';
import { Screen } from '../../../components/Screen';
import {
  calculateHabitCompletion,
  getHabitStreakSummary,
  hasBowelRecordConflict,
  resolveHabitEditDate,
  calculateRecentHabitStats,
  getHabitPositiveFeedback,
  getLocalDateKey,
  habitKeys,
} from '../../../features/habits/habitLogic';
import { getHabitLevelStandard, habitStandards } from '../../../features/habits/habitStandards';
import { getHabitStateLabel } from '../../../features/habits/habitPresentation';
import { getHabitCheckInForDate, useHabitStore } from '../../../features/habits/habitStore';
import { type HabitKey, type HabitRecordLevel } from '../../../features/habits/habitTypes';
import { emergencyGuidance } from '../../safety/healthGuidance';
import { routes } from '../../../navigation/routes';
import { useAppTheme } from '../../../theme/themeProvider';
import { authSessionContext } from '../../../api/sessionContext';
import { LocalReadResource } from '../../../storage/localReadResource';
import { getDailyDataDetails } from '../../data/dailyData';
import { subscribeToLocalDataChanges } from '../../sync/localDataEvents';

const habitItems: Array<{
  icon: ComponentType<AppIconProps>;
  key: HabitKey;
}> = habitKeys.map((key) => ({
  icon: {
    bowel: SquatIcon,
    fiber: Leaf,
    movement: Footprints,
    water: Droplets,
  }[key],
  key,
}));

export default function HabitsScreen() {
  const router = useRouter();
  const { item, date: requested } = useLocalSearchParams<{ item?: string; date?: string }>();
  const focusItem = habitItems.find((habit) => habit.key === item);
  const today = useLocalDay();
  const date = resolveHabitEditDate(requested, today);
  const isToday = date === today;
  const fallbackHref = requested ? routes.trends : routes.home;
  const ready = useHabitStore((state) => state.hasHydrated);
  const authReady = useAuthStore((state) => state.hasHydrated && !state.isLoading);
  const checkIns = useHabitStore((state) => state.checkIns);
  const setHabitLevel = useHabitStore((state) => state.setHabitLevel);
  const clearHabitLevel = useHabitStore((state) => state.clearHabitLevel);
  const generation = useAuthStore(() => authSessionContext.getGeneration());
  const checkIn = date ? getHabitCheckInForDate(checkIns, date) : null;
  const completion = calculateHabitCompletion(checkIn);
  const streak = getHabitStreakSummary(checkIns);
  const recentStats = calculateRecentHabitStats(checkIns);
  const { colors } = useAppTheme();
  const styles = createStyles(colors);

  const [observationReader] = useState(() => new LocalReadResource<boolean>());
  const observed = useSyncExternalStore(observationReader.subscribe, observationReader.getSnapshot);
  const checkDate =
    authReady && ready && checkIn?.bowel === 'not_today' && (!focusItem || focusItem.key === 'bowel') ? date : null;
  const checkObservations = useCallback(() => {
    if (checkDate && authSessionContext.isGenerationCurrent(generation)) {
      void observationReader.load(checkDate, async () =>
        hasBowelRecordConflict('not_today', (await getDailyDataDetails(checkDate)).toiletSessions),
      );
    }
  }, [checkDate, generation, observationReader]);
  useFocusEffect(
    useCallback(() => {
      if (!checkDate) {
        observationReader.reset();
        return;
      }
      checkObservations();
      const unsubscribe = subscribeToLocalDataChanges(checkObservations);
      return () => {
        unsubscribe();
        observationReader.cancel();
      };
    }, [checkDate, checkObservations, observationReader]),
  );
  const observationIsCurrent = checkDate && observed.key === checkDate && observed.generation === generation;

  async function selectHabitLevel(key: HabitKey, level: HabitRecordLevel | null) {
    if (!date || date !== resolveHabitEditDate(requested, getLocalDateKey())) {
      showToast('日期已变化，请核对记录日期后再选择。', { type: 'error' });
      return;
    }
    try {
      if (level === null) await clearHabitLevel(date, key, { generation });
      else await setHabitLevel(date, key, level, { generation });
      void Haptics.selectionAsync().catch(() => undefined);
    } catch {
      showToast('这一项没能记上，请再试一次。', { type: 'error' });
    }
  }
  if (!date)
    return (
      <Screen>
        <AppTopBar fallbackHref={routes.trends} title="小账本" />
        <Text style={styles.footnote}>请选择近 90 天内的记录日期。</Text>
        <AppButton onPress={() => router.replace(routes.trends)}>查看记录日历</AppButton>
      </Screen>
    );
  if (!ready || !authReady)
    return (
      <Screen>
        <AppTopBar fallbackHref={fallbackHref} title="小账本" />
        <HabitLoadingCard />
      </Screen>
    );

  return (
    <Screen>
      <AppTopBar fallbackHref={fallbackHref} title="小账本" />

      {(!focusItem || requested) && (
        <PageHeader
          subtitle={!focusItem ? '想记哪项就记哪项，选个最接近的就好。' : undefined}
          title={requested ? `${date} 的小账本` : '今日小账本'}
        />
      )}
      {!focusItem && (
        <AppCard muted style={styles.summaryCard}>
          <View style={styles.summaryIcon}>
            <ListChecks color={colors.primaryPressed} size={30} strokeWidth={2.4} />
          </View>
          <View style={styles.summaryCopy}>
            <Text style={styles.summaryValue}>{completion}/4</Text>
            <Text style={styles.summaryText}>
              {isToday ? getHabitPositiveFeedback(checkIn, streak.days) : `这天记录了 ${completion} 项。`}
            </Text>
          </View>
        </AppCard>
      )}
      <View style={styles.list}>
        {(focusItem ? [focusItem] : habitItems).map((item) => {
          const Icon = item.icon;
          const activeLevel = checkIn?.[item.key] ?? null;
          const standard = habitStandards[item.key];
          const title = item.key === 'water' && !isToday ? '饮水' : standard.title;
          const options = habitLevelOptions[item.key];

          return (
            <AppCard key={item.key} style={styles.habitCard}>
              <View style={styles.habitHeader}>
                <View style={styles.iconBadge}>
                  <Icon color={colors.primaryPressed} size={24} strokeWidth={2} />
                </View>
                <View style={styles.habitHeaderCopy}>
                  <View style={styles.habitTitleRow}>
                    <Text style={styles.habitTitle}>{title}</Text>
                    {activeLevel ? (
                      <AnimatedLevelIcon
                        habitKey={item.key}
                        level={activeLevel}
                        label={getHabitStateLabel(options, activeLevel, isToday)}
                      />
                    ) : null}
                  </View>
                  <Text style={styles.habitSubtitle}>{standard.goodReference}</Text>
                </View>
              </View>

              {item.key === 'bowel' && observationIsCurrent && observed.data === true ? (
                <Text accessibilityLiveRegion="polite" style={styles.careNote}>
                  这天有一条或多条观察记为“已排出”。可以按实际感受修改下面的分档，或清除小账本的这一项。
                </Text>
              ) : null}
              {item.key === 'bowel' && observationIsCurrent && observed.phase === 'error' ? (
                <AppButton variant="secondary" onPress={checkObservations}>
                  重新核对当天排便观察
                </AppButton>
              ) : null}
              <HabitLevelSlider
                habitKey={item.key}
                level={activeLevel === 'not_today' ? null : activeLevel}
                options={options}
                title={title}
                onChange={(level) => void selectHabitLevel(item.key, level)}
              />
              {item.key === 'bowel' ? (
                <AppButton
                  variant={activeLevel === 'not_today' ? 'primary' : 'secondary'}
                  onPress={() => {
                    if (activeLevel !== 'not_today') void selectHabitLevel('bowel', 'not_today');
                  }}
                >
                  {getHabitLevelStandard('bowel', 'not_today', isToday).label}
                </AppButton>
              ) : null}
              {activeLevel ? <SelectedStandardNote habitKey={item.key} level={activeLevel} isToday={isToday} /> : null}
              {activeLevel ? (
                <AppButton variant="secondary" onPress={() => void selectHabitLevel(item.key, null)}>
                  清除此项
                </AppButton>
              ) : null}
              {item.key === 'bowel' ? (
                <>
                  <Text style={styles.careNote}>{emergencyGuidance}</Text>
                  <AppButton variant="secondary" onPress={() => router.push(routes.safety)}>
                    查看便血和疼痛的就医提示
                  </AppButton>
                </>
              ) : null}
            </AppCard>
          );
        })}
      </View>

      {!focusItem && isToday && (
        <View style={styles.statsRow}>
          <AppCard style={styles.statCard}>
            <Text style={styles.statValue}>{streak.days}</Text>
            <Text style={styles.statLabel}>连续记满（天）</Text>
            <Text style={styles.statLabel}>截至 {streak.throughDate}</Text>
          </AppCard>
          <AppCard style={styles.statCard}>
            <Text style={styles.statValue}>{recentStats.fullCompletionDays}</Text>
            <Text style={styles.statLabel}>近 7 天记满（天）</Text>
          </AppCard>
          <AppCard style={styles.statCard}>
            <Text style={styles.statValue}>{recentStats.totalCompletedItems}</Text>
            <Text style={styles.statLabel}>近 7 天记录</Text>
          </AppCard>
        </View>
      )}
      {focusItem && (
        <AppButton variant="secondary" onPress={() => router.setParams({ item: '' })}>
          查看全部四项
        </AppButton>
      )}
      {!requested && (
        <AppButton variant="secondary" onPress={() => router.push(routes.trends)}>
          在日历中查看或修改其他日期
        </AppButton>
      )}
      <Text style={styles.footnote}>每填写一项都计入记录数，四项记满表示当天的记录齐了。</Text>
    </Screen>
  );
}
