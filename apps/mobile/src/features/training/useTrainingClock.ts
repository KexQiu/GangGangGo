import { loadTrainingCheckpoint } from './trainingCheckpointMigration';
import AsyncStorage from 'expo-sqlite/kv-store';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useCallback, useRef, useState } from 'react';
import { AccessibilityInfo, AppState } from 'react-native';
import { authSessionContext } from '../../api/sessionContext';
import { defaultLocalProfileId } from '../../storage/localDataProfile';
import { useAuthStore } from '../account/authStore';
import { prepareTrainingSession, type TrainingClock } from './trainingClock';
import type { TrainingPreset, TrainingSelection } from './trainingTypes';
import { startTrainingClockLifecycle } from './trainingClockLifecycle';
import { useTrainingPreferencesStore } from './trainingPreferencesStore';

export function useTrainingClock(
  requestedId: string | undefined,
  requestedPlan?: TrainingSelection['plan'],
  selectedGeneration?: number,
) {
  const router = useRouter();
  const runtime = useRef<{
    clock: TrainingClock;
    generation: number;
    key: string;
    selectedPreset: TrainingPreset;
  } | null>(null);
  const accountReady = useAuthStore((state) => state.hasHydrated && !state.isLoading);
  const generation = useAuthStore(() => authSessionContext.getGeneration());
  const selectionExpired = selectedGeneration !== undefined && generation !== selectedGeneration;
  const lifecycle = useRef<ReturnType<typeof startTrainingClockLifecycle> | null>(null);
  const [, redraw] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [readAttempt, setReadAttempt] = useState(0);
  const publish = useCallback((error?: unknown) => {
    if (error !== undefined)
      setError(error ? (error instanceof Error ? error.message : '训练进度保存失败，请重试。') : null);
    redraw((value) => value + 1);
  }, []);
  useFocusEffect(
    useCallback(() => {
      if (!accountReady || selectionExpired || (runtime.current && runtime.current.generation !== generation)) return;
      let disposed = false;
      setReady(false);
      setError(null);
      void (async () => {
        try {
          if (!runtime.current) {
            await useTrainingPreferencesStore.getState().hydrate();
            if (disposed) return;
            authSessionContext.assertGeneration(generation);
            const preferences = useTrainingPreferencesStore.getState();
            if (!preferences.hasHydrated) throw new Error(preferences.error ?? '训练设置尚未读取。');
            const profileId = authSessionContext.current()?.profileId ?? defaultLocalProfileId;
            const key = `xiaotidu-active-training-v2:${profileId}`;
            const oldKey = `xiaotidu-active-training:${profileId}`;
            const saved = loadTrainingCheckpoint(AsyncStorage, key, oldKey);
            const entry = prepareTrainingSession(
              requestedId,
              preferences.preferences,
              saved,
              (checkpoint) => {
                authSessionContext.assertGeneration(generation);
                AsyncStorage.setItemSync(key, JSON.stringify(checkpoint));
              },
              requestedPlan,
            );
            if (entry.guidePresetId) {
              router.replace({ pathname: '/training/guide', params: { presetId: entry.guidePresetId } });
              return;
            }
            runtime.current = { clock: entry.clock, generation, key, selectedPreset: entry.selectedPreset };
          }
          lifecycle.current = startTrainingClockLifecycle(runtime.current.clock, publish, () => {
            if (!authSessionContext.isGenerationCurrent(generation)) return;
            void Haptics.selectionAsync().catch(() => undefined);
            AccessibilityInfo.announceForAccessibility('练习已暂停，请充分放松。');
          });
          setReady(true);
          publish(null);
        } catch (error) {
          if (!disposed) publish(error);
        }
      })();
      return () => {
        disposed = true;
        lifecycle.current?.();
        lifecycle.current = null;
      };
      // 点「重新读取训练进度」时，页面仍在前台，也要再执行一次读取。
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [accountReady, generation, requestedId, requestedPlan, selectionExpired, publish, readAttempt, router]),
  );
  const confirmPrompt = useCallback(() => {
    const current = runtime.current;
    if (!current) return;
    try {
      authSessionContext.assertGeneration(current.generation);
      if (AppState.currentState !== 'active') lifecycle.current?.pause();
      else
        current.clock.confirmPrompt((phase) => {
          void (
            phase === 'contract' ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light) : Haptics.selectionAsync()
          ).catch(() => undefined);
        });
      lifecycle.current?.refresh();
      publish(null);
    } catch (error) {
      publish(error);
    }
  }, [publish]);
  function setPaused(paused: boolean) {
    try {
      const current = runtime.current;
      if (!current) return;
      authSessionContext.assertGeneration(current.generation);
      if (paused) current.clock.pause();
      else if (AppState.currentState === 'active') current.clock.resume();
      lifecycle.current?.refresh();
      publish(null);
    } catch (error) {
      publish(error);
    }
  }
  function clear() {
    const current = runtime.current;
    if (!current) return;
    authSessionContext.assertGeneration(current.generation);
    // 停止运行后才移除，避免 cleanup 再写回已保存的检查点。
    lifecycle.current?.();
    lifecycle.current = null;
    AsyncStorage.removeItemSync(current.key);
    runtime.current = null;
  }
  const ownerChanged = selectionExpired || (runtime.current !== null && runtime.current.generation !== generation);
  const clock = accountReady && !ownerChanged ? runtime.current?.clock : undefined;
  return {
    ready: ready && Boolean(clock),
    error: ownerChanged ? '账号已切换，请回到训练页。' : error,
    clock,
    selectedPreset: clock ? runtime.current?.selectedPreset : undefined,
    generation: runtime.current?.generation,
    elapsedSeconds: clock?.elapsedSeconds ?? 0,
    isPaused: clock?.paused ?? true,
    setPaused,
    confirmPrompt,
    clear,
    publish,
    retryRead: accountReady && !ownerChanged ? () => setReadAttempt((attempt) => attempt + 1) : undefined,
  };
}
