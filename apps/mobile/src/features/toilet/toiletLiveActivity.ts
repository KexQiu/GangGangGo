import { AppState, Platform } from 'react-native';

import liveActivityModule from '../../../modules/live-activity';

import { useAuthStore } from '../account/authStore';
import { useAppSettingsStore } from '../settings/appSettingsStore';
import { getToiletLiveActivitySnapshot } from './toiletLogic';
import { recoverToiletLiveActivityState } from './toiletLiveActivityRecovery';
import {
  getActiveToiletTimerElapsedSeconds,
  ownsToiletTimer,
  useToiletTimerSessionStore,
} from './toiletTimerSessionStore';
import { recoverCompletedToiletTimer } from './toiletDraftService';

const nativeModule = Platform.OS === 'ios' ? liveActivityModule : null;

export async function isToiletLiveActivitySupported(): Promise<boolean> {
  if (!nativeModule) {
    return false;
  }

  try {
    return await nativeModule.isSupported();
  } catch {
    return false;
  }
}

export async function pauseToiletLiveActivity(activityId: string | null, elapsedSeconds: number): Promise<void> {
  if (!nativeModule || !activityId) {
    return;
  }

  try {
    await nativeModule.pause(activityId, elapsedSeconds, getToiletLiveActivitySnapshot(elapsedSeconds));
  } catch {
    // Native Live Activity failure should not block the in-app timer.
  }
}

export async function resumeToiletLiveActivity(activityId: string | null, elapsedSeconds: number): Promise<void> {
  if (!nativeModule || !activityId) {
    return;
  }

  try {
    await nativeModule.resume(activityId, elapsedSeconds, getToiletLiveActivitySnapshot(elapsedSeconds));
  } catch {
    // Native Live Activity failure should not block the in-app timer.
  }
}

export async function syncToiletLiveActivity(
  activityId: string | null,
  elapsedSeconds: number,
  isPaused: boolean,
): Promise<void> {
  if (!nativeModule || !activityId) {
    return;
  }

  try {
    await nativeModule.sync(activityId, elapsedSeconds, isPaused, getToiletLiveActivitySnapshot(elapsedSeconds));
  } catch {
    // Native Live Activity failure should not block the in-app timer.
  }
}

export async function endToiletLiveActivity(activityId: string | null, elapsedSeconds: number): Promise<void> {
  if (!nativeModule || !activityId) {
    return;
  }

  try {
    await nativeModule.end(activityId, elapsedSeconds, getToiletLiveActivitySnapshot(elapsedSeconds));
  } catch {
    // Native Live Activity failure should not block the in-app timer.
  }
}

export async function reconcileToiletLiveActivity(
  activityId: string | null,
  startedAtISO: string,
  elapsedSeconds: number,
  isPaused: boolean,
): Promise<string | null | undefined> {
  if (!nativeModule) {
    return undefined;
  }

  try {
    return await nativeModule.reconcile(
      activityId,
      startedAtISO,
      elapsedSeconds,
      isPaused,
      getToiletLiveActivitySnapshot(elapsedSeconds),
    );
  } catch {
    return undefined;
  }
}

// All native activity creation goes through this queue, including a timer already in progress.
let refreshQueue = Promise.resolve();
export function startToiletLiveActivityLifecycle() {
  if (!nativeModule) return () => {};
  const endAll = () => nativeModule.endAll();
  let revision = 0;
  let checkRestoredTimer = true;
  const readState = () => {
    const auth = useAuthStore.getState();
    const { session } = useToiletTimerSessionStore.getState();
    return {
      isEnabled: useAppSettingsStore.getState().toiletLiveActivityEnabled,
      session: auth.hasHydrated && !auth.isLoading && session && ownsToiletTimer(session) ? session : null,
    };
  };

  async function checkDraft() {
    const auth = useAuthStore.getState();
    if (!checkRestoredTimer || !auth.hasHydrated || auth.isLoading) return;
    if (readState().session) await recoverCompletedToiletTimer();
    checkRestoredTimer = false;
  }

  function refresh() {
    const request = ++revision;
    if (!useAppSettingsStore.persist.hasHydrated() || !useToiletTimerSessionStore.persist.hasHydrated()) return;
    refreshQueue = refreshQueue
      .then(async () => {
        if (request !== revision) return;
        const { isEnabled } = readState();
        if (isEnabled && !useAuthStore.getState().hasHydrated) return;
        if (isEnabled) await checkDraft();
        if (request !== revision) return;
        await recoverToiletLiveActivityState({
          endAll,
          getElapsedSeconds: getActiveToiletTimerElapsedSeconds,
          readState,
          reconcile: (timer, elapsed) =>
            reconcileToiletLiveActivity(timer.liveActivityId, timer.startedAt, elapsed, timer.isPaused),
          setActivityId: (id) => useToiletTimerSessionStore.getState().setLiveActivityId(id),
        });
        if (!isEnabled) await checkDraft();
      })
      .catch(() => undefined);
  }

  const stopSettings = useAppSettingsStore.subscribe((state, prev) => {
    if (state.toiletLiveActivityEnabled !== prev.toiletLiveActivityEnabled) refresh();
  });
  const stopTimer = useToiletTimerSessionStore.subscribe((state, prev) => {
    if (state.session?.id !== prev.session?.id) refresh();
  });
  const stopAuth = useAuthStore.subscribe((state, prev) => {
    if (state.hasHydrated !== prev.hasHydrated || state.isLoading !== prev.isLoading) refresh();
  });
  const stopSettingsHydration = useAppSettingsStore.persist.onFinishHydration(refresh);
  const stopTimerHydration = useToiletTimerSessionStore.persist.onFinishHydration(refresh);
  const foreground = AppState.addEventListener('change', (state) => {
    if (state === 'active') refresh();
  });
  refresh();
  return () => {
    revision++;
    stopSettings();
    stopTimer();
    stopAuth();
    stopSettingsHydration();
    stopTimerHydration();
    foreground.remove();
  };
}
