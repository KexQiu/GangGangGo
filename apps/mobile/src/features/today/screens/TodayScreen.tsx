import { ReminderSetupPrompt, ToiletPriorityCard, TrainingQuickStartCard } from '../sections/TodaySections';
import { useRouter } from 'expo-router';
import { useRef } from 'react';
import { showToast } from '../../../components/toast/AppToast';
import { useLocalDay } from '../../../navigation/useLocalDay';
import { useAuthStore } from '../../account/authStore';
import { PendingToiletRecords } from '../../toilet/components/PendingToiletRecords';
import { startToiletTimer } from '../../toilet/startToiletTimer';
import { ownsToiletTimer, useToiletTimerSessionStore } from '../../toilet/toiletTimerSessionStore';

import { PageHeader } from '../../../components/PageHeader';
import { Screen } from '../../../components/Screen';
import { HabitQuickCheckInCard } from '../../../features/habits/HabitQuickCheckInCard';
import { hasAnyReminderEnabled } from '../../../features/reminders/reminderLogic';
import { useReminderStore } from '../../../features/reminders/reminderStore';
import {
  getTodayCompletedTrainingCount,
  getTodayTrainingRecordCount,
  useTrainingStore,
} from '../../../features/training/trainingStore';
import { routes } from '../../../navigation/routes';

import { useTrainingPreferencesStore } from '../../training/trainingPreferencesStore';

export default function HomeScreen() {
  const router = useRouter();
  const today = useLocalDay();
  const openingTimer = useRef(false);
  const authReady = useAuthStore((state) => state.hasHydrated && !state.isLoading);
  const timer = useToiletTimerSessionStore((state) => state.session);
  const trainingTarget = useTrainingPreferencesStore((state) => state.preferences.dailyTarget);
  const reminderSettings = useReminderStore((state) => state.settings);
  const remindersReady = useReminderStore((state) => state.hasHydrated);
  const trainingSessions = useTrainingStore((state) => state.sessions);
  const todayTrainingCount = getTodayCompletedTrainingCount(trainingSessions, today);
  const hasReminderEnabled = hasAnyReminderEnabled(reminderSettings);
  async function openTimer() {
    if (openingTimer.current) return;
    openingTimer.current = true;
    try {
      await startToiletTimer();
      router.navigate(routes.toilet);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '没能打开计时，请再试一次。', { type: 'error' });
    } finally {
      openingTimer.current = false;
    }
  }

  return (
    <Screen>
      <PageHeader title="今天轻轻安排一下" />

      <ToiletPriorityCard
        disabled={!authReady}
        status={
          !authReady || !timer ? 'idle' : !ownsToiletTimer(timer) ? 'other' : timer.isPaused ? 'paused' : 'running'
        }
        onPress={() => void openTimer()}
        onAddObservation={() => router.push(routes.toiletManual)}
      />
      <PendingToiletRecords />

      {remindersReady && !hasReminderEnabled ? (
        <ReminderSetupPrompt onPress={() => router.push(routes.reminders)} />
      ) : null}

      <TrainingQuickStartCard
        completedCount={todayTrainingCount}
        recordCount={getTodayTrainingRecordCount(trainingSessions, today)}
        onPress={() => router.push(routes.training)}
        target={trainingTarget}
      />

      <HabitQuickCheckInCard compact showDetailsButton today={today} />
    </Screen>
  );
}
