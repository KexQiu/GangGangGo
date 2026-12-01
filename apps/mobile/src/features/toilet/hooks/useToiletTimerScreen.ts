import { useAudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, type AppStateStatus } from 'react-native';
import { showToast } from '../../../components/toast/AppToast';
import { authSessionContext } from '../../../api/sessionContext';
import { useAuthStore } from '../../account/authStore';
import { finishToiletTimer, recoverCompletedToiletTimer } from '../toiletDraftService';
import { startToiletTimer } from '../startToiletTimer';

import { useAppSettingsStore } from '../../settings/appSettingsStore';
import { getToiletStageCopy, getToiletTimerStage } from '../toiletLogic';
import {
  endToiletLiveActivity,
  pauseToiletLiveActivity,
  resumeToiletLiveActivity,
  syncToiletLiveActivity,
} from '../toiletLiveActivity';
import {
  getActiveToiletTimerElapsedSeconds,
  ownsToiletTimer,
  type ActiveToiletTimerSession,
  useToiletTimerSessionStore,
} from '../toiletTimerSessionStore';
import {
  playToiletStageSound,
  stopToiletStageSound,
  TOILET_STAGE_SOUND_SOURCES,
  type ToiletStageSoundPlayers,
} from '../toiletStageSoundService';

type CompletedTimer = {
  draftId: string;
};

type ToiletTimerScreenOptions = {
  onComplete: (timer: CompletedTimer) => void;
  onDiscard: () => void;
};

export function useToiletTimerScreen({ onComplete, onDiscard }: ToiletTimerScreenOptions) {
  const [, setTick] = useState(0);
  const [isFinishing, setIsFinishing] = useState(false);
  const finishing = useRef(false);
  const authLoading = useAuthStore((state) => state.isLoading || !state.hasHydrated);
  const deviceSession = useToiletTimerSessionStore((state) => state.session);
  const otherTimer = !authLoading && deviceSession !== null && !ownsToiletTimer(deviceSession);
  const session = authLoading || otherTimer ? null : deviceSession;
  const pauseSession = useToiletTimerSessionStore((state) => state.pauseSession);
  const resumeSession = useToiletTimerSessionStore((state) => state.resumeSession);
  const clearSession = useToiletTimerSessionStore((state) => state.clearSession);
  const toiletStageSoundEnabled = useAppSettingsStore((state) => state.toiletStageSoundEnabled);
  const gentleWarningSoundPlayer = useAudioPlayer(TOILET_STAGE_SOUND_SOURCES.gentle_warning, {
    downloadFirst: true,
    keepAudioSessionActive: true,
    updateInterval: 80,
  });
  const strongWarningSoundPlayer = useAudioPlayer(TOILET_STAGE_SOUND_SOURCES.strong_warning, {
    downloadFirst: true,
    keepAudioSessionActive: true,
    updateInterval: 80,
  });
  const overtimeSoundPlayer = useAudioPlayer(TOILET_STAGE_SOUND_SOURCES.overtime, {
    downloadFirst: true,
    keepAudioSessionActive: true,
    updateInterval: 80,
  });
  const severeWarningSoundPlayer = useAudioPlayer(TOILET_STAGE_SOUND_SOURCES.severe_warning, {
    downloadFirst: true,
    keepAudioSessionActive: true,
    updateInterval: 80,
  });
  const soundPlayers = useMemo<ToiletStageSoundPlayers>(
    () => ({
      gentle_warning: gentleWarningSoundPlayer,
      overtime: overtimeSoundPlayer,
      severe_warning: severeWarningSoundPlayer,
      strong_warning: strongWarningSoundPlayer,
    }),
    [gentleWarningSoundPlayer, overtimeSoundPlayer, severeWarningSoundPlayer, strongWarningSoundPlayer],
  );
  const lastStageRef = useRef(getToiletTimerStage(0));
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);
  const activeSessionRef = useRef<string | null>(null);
  const sessionRef = useRef<ActiveToiletTimerSession | null>(session);
  const elapsedSeconds = getActiveToiletTimerElapsedSeconds(session);
  const isPaused = session?.isPaused ?? false;
  const stage = getToiletTimerStage(elapsedSeconds);
  const hasStarted = Boolean(session);

  sessionRef.current = session;

  useEffect(() => () => stopToiletStageSound(soundPlayers), [soundPlayers]);
  useEffect(() => {
    if (authLoading) return;
    let active = true;
    const recover = () => {
      void recoverCompletedToiletTimer().catch(() => {
        if (active) showToast('计时恢复失败，请重新打开。', { type: 'error' });
      });
    };
    const unsubscribe = useToiletTimerSessionStore.persist.onFinishHydration(recover);
    if (useToiletTimerSessionStore.persist.hasHydrated()) recover();
    return () => {
      active = false;
      unsubscribe();
    };
  }, [authLoading]);

  useEffect(() => {
    if (!hasStarted || isPaused) return;
    const timer = setInterval(() => setTick((current) => current + 1), 1000);
    return () => clearInterval(timer);
  }, [hasStarted, isPaused]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      const wasActive = appStateRef.current === 'active';
      appStateRef.current = nextState;
      const currentSession = sessionRef.current;

      if (nextState === 'active') {
        const currentElapsedSeconds = getActiveToiletTimerElapsedSeconds(currentSession);
        void syncToiletLiveActivity(
          currentSession?.liveActivityId ?? null,
          currentElapsedSeconds,
          currentSession?.isPaused ?? false,
        );
        lastStageRef.current = getToiletTimerStage(currentElapsedSeconds);
        setTick((current) => current + 1);
        return;
      }

      if (wasActive && currentSession) {
        const currentElapsedSeconds = getActiveToiletTimerElapsedSeconds(currentSession);
        void syncToiletLiveActivity(currentSession.liveActivityId, currentElapsedSeconds, currentSession.isPaused);
      }
    });

    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (activeSessionRef.current !== (session?.startedAt ?? null)) {
      activeSessionRef.current = session?.startedAt ?? null;
      lastStageRef.current = stage;
      return;
    }
    if (!hasStarted || lastStageRef.current === stage) return;

    lastStageRef.current = stage;
    const currentSession = sessionRef.current;
    void syncToiletLiveActivity(
      currentSession?.liveActivityId ?? null,
      getActiveToiletTimerElapsedSeconds(currentSession),
      currentSession?.isPaused ?? false,
    );
    if (appStateRef.current !== 'active') return;

    void Haptics.notificationAsync(
      stage === 'severe_warning' ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Warning,
    ).catch(() => undefined);
    if (toiletStageSoundEnabled) void playToiletStageSound(stage, soundPlayers);
  }, [hasStarted, session?.startedAt, soundPlayers, stage, toiletStageSoundEnabled]);

  async function startTimer() {
    try {
      await startToiletTimer();
    } catch (error) {
      showToast(error instanceof Error ? error.message : '没能开始计时，请再试一次。', { type: 'error' });
    }
  }

  async function endTimer() {
    if (!session || finishing.current) return;
    finishing.current = true;
    setIsFinishing(true);
    try {
      const generation = authSessionContext.captureLocalGeneration();
      const draftId = await finishToiletTimer(session.id, new Date());
      stopToiletStageSound(soundPlayers);
      void endToiletLiveActivity(session.liveActivityId, elapsedSeconds);
      authSessionContext.assertGeneration(generation);
      if (draftId) onComplete({ draftId });
      else showToast('这次计时已经处理完成，可在数据页查看已保存记录。');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '草稿保存失败，请重试。', { type: 'error' });
    } finally {
      finishing.current = false;
      setIsFinishing(false);
    }
  }

  async function confirmDiscardTimer() {
    if (finishing.current || !deviceSession || authLoading) return;
    const generation = authSessionContext.getGeneration();
    const currentTimer = () => {
      const current = useToiletTimerSessionStore.getState().session;
      return authSessionContext.isGenerationCurrent(generation) && current?.id === deviceSession.id ? current : null;
    };
    const current = currentTimer();
    if (!current) return;
    const pausedByDialog = !otherTimer && !current.isPaused;
    const pausedElapsedSeconds = getActiveToiletTimerElapsedSeconds(current);
    if (pausedByDialog) {
      try {
        await pauseSession(pausedElapsedSeconds);
      } catch {
        showToast('没能暂停这次计时，请再试一次。', { type: 'error' });
        return;
      }
      if (!currentTimer()) return;
      void pauseToiletLiveActivity(current.liveActivityId, pausedElapsedSeconds);
    }

    Alert.alert('放弃这次计时？', '这段时间不会记进小账本。', [
      {
        onPress: () => {
          const latest = currentTimer();
          if (pausedByDialog && latest?.isPaused) {
            void resumeSession()
              .then(() => {
                if (currentTimer())
                  void resumeToiletLiveActivity(latest.liveActivityId, getActiveToiletTimerElapsedSeconds(latest));
              })
              .catch(() => showToast('计时仍在暂停，点「继续」可以再试一次。', { type: 'error' }));
          }
        },
        style: 'cancel',
        text: '保留计时',
      },
      {
        onPress: async () => {
          const latest = currentTimer();
          if (!latest) return;
          try {
            await clearSession();
          } catch {
            showToast('这次计时还在，请再试一次。', { type: 'error' });
            return;
          }
          void endToiletLiveActivity(latest.liveActivityId, getActiveToiletTimerElapsedSeconds(latest));
          stopToiletStageSound(soundPlayers);
          if (authSessionContext.isGenerationCurrent(generation)) onDiscard();
        },
        style: 'destructive',
        text: '放弃计时',
      },
    ]);
  }

  async function togglePause() {
    const current = useToiletTimerSessionStore.getState().session;
    if (
      !session ||
      current?.id !== session.id ||
      current.isPaused !== session.isPaused ||
      !ownsToiletTimer(current) ||
      finishing.current
    )
      return;
    const currentElapsedSeconds = getActiveToiletTimerElapsedSeconds(current);
    void Haptics.selectionAsync().catch(() => undefined);
    try {
      if (current.isPaused) await resumeSession();
      else await pauseSession(currentElapsedSeconds);
      const latest = useToiletTimerSessionStore.getState().session;
      if (latest?.id !== current.id || latest.isPaused === current.isPaused) return;
      if (latest.isPaused) void pauseToiletLiveActivity(latest.liveActivityId, currentElapsedSeconds);
      else void resumeToiletLiveActivity(latest.liveActivityId, currentElapsedSeconds);
    } catch {
      showToast('计时状态没能保存，请再试一次。', { type: 'error' });
    }
  }

  return {
    confirmDiscardTimer,
    elapsedSeconds,
    endTimer,
    hasStarted,
    authLoading,
    otherTimer,
    isPaused,
    isFinishing,
    stage,
    stageCopy: getToiletStageCopy(stage),
    startTimer,
    togglePause,
  };
}
