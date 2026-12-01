import { AppState } from 'react-native';
import { useAuthStore } from '../account/authStore';
import { useAppSettingsStore } from '../settings/appSettingsStore';
import { cancelToiletStageNotifications, syncToiletStageNotifications } from './toiletStageNotificationService';
import {
  getActiveToiletTimerElapsedSeconds,
  ownsToiletTimer,
  useToiletTimerSessionStore,
} from './toiletTimerSessionStore';

/** Keep system reminders in step with the timer even after leaving its screen. */
export function startToiletStageNotificationLifecycle() {
  let appState = AppState.currentState;
  let revision = 0;
  let lastKey: string | null = null;
  let pending = Promise.resolve();
  function refresh() {
    const auth = useAuthStore.getState();
    const { session } = useToiletTimerSessionStore.getState();
    const running =
      appState !== 'active' &&
      auth.hasHydrated &&
      !auth.isLoading &&
      useAppSettingsStore.getState().toiletStageNotificationEnabled &&
      session &&
      ownsToiletTimer(session) &&
      !session.isPaused
        ? session
        : null;
    const key = running ? `${running.id}/${running.lastResumedAt}/${running.baseElapsedSeconds}` : 'clear';
    if (key === lastKey) return;
    lastKey = key;
    const request = ++revision;
    pending = pending
      .then(async () => {
        if (request !== revision) return;
        if (running) await syncToiletStageNotifications(getActiveToiletTimerElapsedSeconds(running));
        else await cancelToiletStageNotifications();
      })
      .catch(() => {
        if (request === revision) lastKey = null;
      });
  }
  const subscription = AppState.addEventListener('change', (state) => {
    appState = state;
    refresh();
  });
  const unsubscribes = [
    useToiletTimerSessionStore.subscribe(refresh),
    useAppSettingsStore.subscribe(refresh),
    useAuthStore.subscribe(refresh),
  ];
  refresh();
  return () => {
    revision += 1;
    subscription.remove();
    unsubscribes.forEach((unsubscribe) => unsubscribe());
  };
}
