import type { ComponentType } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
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
  calculateHabitStreak,
  calculateRecentHabitStats,
  createEmptyHabitCheckIn,
  getHabitPositiveFeedback,
  getLocalDateKey,
  habitKeys,
} from '../../../features/habits/habitLogic';
import { habitStandards } from '../../../features/habits/habitStandards';
import { getHabitStateLabel } from '../../../features/habits/habitPresentation';
import { getHabitCheckInForDate, useHabitStore } from '../../../features/habits/habitStore';
import { type HabitKey, type HabitRecordLevel } from '../../../features/habits/habitTypes';
import { emergencyGuidance } from '../../safety/healthGuidance';
import { routes } from '../../../navigation/routes';
import { useAppTheme } from '../../../theme/themeProvider';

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
  const { item } = useLocalSearchParams<{ item?: string }>();
  const focusItem = habitItems.find((habit) => habit.key === item);
  const today = useLocalDay();
  const ready = useHabitStore((state) => state.hasHydrated);
  const authReady = useAuthStore((state) => state.hasHydrated && !state.isLoading);
  const checkIns = useHabitStore((state) => state.checkIns);
  const setHabitLevel = useHabitStore((state) => state.setHabitLevel);
  const clearHabitLevel = useHabitStore((state) => state.clearHabitLevel);
  const todayCheckIn = getHabitCheckInForDate(checkIns, today) ?? createEmptyHabitCheckIn(today);
  const completion = calculateHabitCompletion(todayCheckIn);
  const streak = calculateHabitStreak(checkIns);
  const recentStats = calculateRecentHabitStats(checkIns);
  const { colors } = useAppTheme();
  const styles = createStyles(colors);

  async function selectHabitLevel(key: HabitKey, level: HabitRecordLevel | null) {
    const date = getLocalDateKey();
    try {
      if (level === null) await clearHabitLevel(date, key);
      else await setHabitLevel(date, key, level);
      void Haptics.selectionAsync().catch(() => undefined);
    } catch {
      showToast('这一项没能记上，请再试一次。', { type: 'error' });
    }
  }
  if (!ready || !authReady)
    return (
      <Screen>
        <AppTopBar fallbackHref={routes.home} title="小账本" />
        <HabitLoadingCard />
      </Screen>
    );

  return (
    <Screen>
      <AppTopBar fallbackHref={routes.home} title="小账本" />

      {!focusItem && (
        <>
          <PageHeader subtitle="想记哪项就记哪项，选个最接近的就好。" title="今日小账本" />

          <AppCard muted style={styles.summaryCard}>
            <View style={styles.summaryIcon}>
              <ListChecks color={colors.primaryPressed} size={30} strokeWidth={2.4} />
            </View>
            <View style={styles.summaryCopy}>
              <Text style={styles.summaryValue}>{completion}/4</Text>
              <Text style={styles.summaryText}>{getHabitPositiveFeedback(todayCheckIn, streak)}</Text>
            </View>
          </AppCard>
        </>
      )}
      <View style={styles.list}>
        {(focusItem ? [focusItem] : habitItems).map((item) => {
          const Icon = item.icon;
          const activeLevel = todayCheckIn[item.key];
          const standard = habitStandards[item.key];
          const options = habitLevelOptions[item.key];

          return (
            <AppCard key={item.key} style={styles.habitCard}>
              <View style={styles.habitHeader}>
                <View style={styles.iconBadge}>
                  <Icon color={colors.primaryPressed} size={24} strokeWidth={2} />
                </View>
                <View style={styles.habitHeaderCopy}>
                  <View style={styles.habitTitleRow}>
                    <Text style={styles.habitTitle}>{standard.title}</Text>
                    {activeLevel ? (
                      <AnimatedLevelIcon
                        habitKey={item.key}
                        level={activeLevel}
                        label={getHabitStateLabel(options, activeLevel)}
                      />
                    ) : null}
                  </View>
                  <Text style={styles.habitSubtitle}>{standard.goodReference}</Text>
                </View>
              </View>

              <HabitLevelSlider
                habitKey={item.key}
                level={activeLevel === 'not_today' ? null : activeLevel}
                options={options}
                title={standard.title}
                onChange={(level) => void selectHabitLevel(item.key, level)}
              />
              {item.key === 'bowel' ? (
                <AppButton
                  variant={activeLevel === 'not_today' ? 'primary' : 'secondary'}
                  onPress={() => {
                    if (activeLevel !== 'not_today') void selectHabitLevel('bowel', 'not_today');
                  }}
                >
                  今日未排便
                </AppButton>
              ) : null}
              {activeLevel ? <SelectedStandardNote habitKey={item.key} level={activeLevel} /> : null}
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

      {!focusItem && (
        <View style={styles.statsRow}>
          <AppCard style={styles.statCard}>
            <Text style={styles.statValue}>{streak}</Text>
            <Text style={styles.statLabel}>连续记满（天）</Text>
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
      <Text style={styles.footnote}>每填写一项都计入记录数，四项记满表示当天的记录齐了。</Text>
    </Screen>
  );
}
