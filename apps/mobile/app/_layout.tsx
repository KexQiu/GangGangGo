import { useTrainingPreferencesStore } from '../src/features/training/trainingPreferencesStore';
import { QueryClientProvider } from '@tanstack/react-query';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';

import { queryClient } from '../src/api/queryClient';
import { authSessionContext } from '../src/api/sessionContext';
import { AppToastHost } from '../src/components/toast/AppToast';
import { useAuthStore } from '../src/features/account/authStore';
import { purgeExpiredLocalHealthData, rebuildRecentDailySummaries } from '../src/features/data/dailyData';
import { useHabitStore } from '../src/features/habits/habitStore';
import { subscribeToFriendNotificationResponses } from '../src/features/friends/friendNotificationNavigation';
import { configureNotificationHandler } from '../src/features/reminders/notificationService';
import { startReminderLifecycle } from '../src/features/reminders/reminderLifecycle';
import { useReminderStore } from '../src/features/reminders/reminderStore';
import { notifyLocalDataChanged, subscribeToLocalDataChanges } from '../src/features/sync/localDataEvents';
import { syncCoordinator } from '../src/features/sync/syncCoordinator';
import { startToiletLiveActivityLifecycle } from '../src/features/toilet/toiletLiveActivity';
import { startToiletStageNotificationLifecycle } from '../src/features/toilet/toiletStageNotificationLifecycle';
import { useToiletStore } from '../src/features/toilet/toiletStore';
import { useTrainingStore } from '../src/features/training/trainingStore';
import {
  flushGrowthEvents,
  trackActivationCompleted,
  trackGrowthEvent,
} from '../src/features/growth/growthEventTracker';
import { startWatchConnectivityEventListener } from '../src/features/watch/watchSyncService';
import { routes } from '../src/navigation/routes';
import { AppThemeProvider, useAppTheme } from '../src/theme/themeProvider';

function RootStack() {
  const router = useRouter();
  const theme = useAppTheme();
  const authHasHydrated = useAuthStore((state) => state.hasHydrated);

  useEffect(() => {
    const stopReminders = startReminderLifecycle();
    const stopLiveActivity = startToiletLiveActivityLifecycle();
    const stopTimerReminders = startToiletStageNotificationLifecycle();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void flushGrowthEvents();
    });
    const unsubscribeDataChanges = subscribeToLocalDataChanges((_revision, source) => {
      if (source === 'local') trackActivationCompleted();
    });
    return () => {
      subscription.remove();
      stopReminders();
      stopLiveActivity();
      stopTimerReminders();
      unsubscribeDataChanges();
    };
  }, []);

  useEffect(() => {
    if (!authHasHydrated) return;
    trackGrowthEvent('app_opened', { source: 'app_open' });
    void flushGrowthEvents();
  }, [authHasHydrated]);

  useEffect(() => {
    configureNotificationHandler();
    startWatchConnectivityEventListener();
    return subscribeToFriendNotificationResponses((friendUserId) => {
      router.push(routes.friendEvents(friendUserId));
    });
  }, [router]);

  useEffect(() => {
    if (!authHasHydrated) return;
    let cancelled = false;

    async function hydrateAppData() {
      let generation: number | undefined;
      try {
        const ownerGeneration = authSessionContext.captureLocalGeneration();
        generation = ownerGeneration;
        await authSessionContext.runExclusive(ownerGeneration, async () => {
          await purgeExpiredLocalHealthData();
          authSessionContext.assertGeneration(ownerGeneration);
          await rebuildRecentDailySummaries();
          authSessionContext.assertGeneration(ownerGeneration);
        });
        if (!cancelled && authSessionContext.isGenerationCurrent(ownerGeneration)) notifyLocalDataChanged('remote');
      } catch {
        // A cleanup or summary rebuild failure should not block the local stores from loading.
      }

      if (cancelled) return;
      if (generation !== undefined && authSessionContext.isGenerationCurrent(generation)) {
        await Promise.all([
          useTrainingStore.getState().hydrate(),
          useTrainingPreferencesStore.getState().hydrate(),
          useToiletStore.getState().hydrate(),
          useHabitStore.getState().hydrate(),
        ]);
      }

      if (cancelled) return;
      await useReminderStore.getState().hydrate();
      if (!cancelled) syncCoordinator.start();
    }

    void hydrateAppData();
    return () => {
      cancelled = true;
      syncCoordinator.stop();
    };
  }, [authHasHydrated]);

  return (
    <>
      <StatusBar style={theme.resolvedScheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          animation: theme.reduceMotion ? 'none' : 'default',
          contentStyle: { backgroundColor: theme.colors.background },
          headerShown: false,
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      </Stack>
      <AppToastHost />
    </>
  );
}

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        <AppThemeProvider>
          <RootStack />
        </AppThemeProvider>
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
