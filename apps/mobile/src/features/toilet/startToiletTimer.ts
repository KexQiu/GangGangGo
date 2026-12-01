import * as Haptics from 'expo-haptics';

import { authSessionContext } from '../../api/sessionContext';
import { useAuthStore } from '../account/authStore';
import { useAppSettingsStore } from '../settings/appSettingsStore';
import { endToiletLiveActivity, pauseToiletLiveActivity, startToiletLiveActivity } from './toiletLiveActivity';
import { ensureToiletStageNotificationPermission } from './toiletStageNotificationService';
import { getActiveToiletTimerElapsedSeconds, useToiletTimerSessionStore } from './toiletTimerSessionStore';

/** Both entry points resume an existing timer. Only a new timer starts device feedback. */
export async function startToiletTimer() {
  const auth = useAuthStore.getState();
  if (!auth.hasHydrated || auth.isLoading) throw new Error('正在打开你的记录，请稍等一下。');
  const generation = authSessionContext.captureLocalGeneration();
  const { persist } = useToiletTimerSessionStore;
  if (!persist.hasHydrated()) {
    await persist.rehydrate();
    if (!persist.hasHydrated()) throw new Error('没能读到上次的计时，请再试一次。');
  }
  authSessionContext.assertGeneration(generation);
  const startedAt = new Date().toISOString();
  const id = await useToiletTimerSessionStore
    .getState()
    .startSession(startedAt)
    .catch(() => {
      throw new Error('计时没能保存到手机上，请再试一次。');
    });
  authSessionContext.assertGeneration(generation);
  if (!id) return;

  const settings = useAppSettingsStore.getState();
  void Haptics.selectionAsync().catch(() => undefined);
  if (settings.toiletStageNotificationEnabled) void ensureToiletStageNotificationPermission().catch(() => undefined);
  if (!settings.toiletLiveActivityEnabled) return;
  void startToiletLiveActivity(startedAt, 0).then(async (activityId) => {
    if (!activityId) return;
    const current = useToiletTimerSessionStore.getState();
    if (current.session?.id !== id || !authSessionContext.isGenerationCurrent(generation)) {
      await endToiletLiveActivity(activityId, 0);
      return;
    }
    try {
      await current.setLiveActivityId(activityId);
    } catch {
      await endToiletLiveActivity(activityId, 0);
      return;
    }
    const latest = useToiletTimerSessionStore.getState().session;
    if (latest?.id === id && latest.isPaused)
      await pauseToiletLiveActivity(activityId, getActiveToiletTimerElapsedSeconds(latest));
  });
}
