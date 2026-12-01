import AsyncStorage from 'expo-sqlite/kv-store';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { notifyLocalDataChanged } from '../sync/localDataEvents';
import { authSessionContext } from '../../api/sessionContext';
import type { WatchEventOwner } from '../watch/watchTypes';

export type ActiveToiletTimerSession = {
  owner: WatchEventOwner | null;
  id: string;
  baseElapsedSeconds: number;
  isPaused: boolean;
  lastResumedAt: string | null;
  liveActivityId: string | null;
  startedAt: string;
};

type ToiletTimerSessionState = {
  clearSession: () => Promise<void>;
  pauseSession: (elapsedSeconds: number) => Promise<void>;
  resumeSession: () => Promise<void>;
  session: ActiveToiletTimerSession | null;
  setLiveActivityId: (activityId: string | null) => Promise<void>;
  startSession: (startedAt: string) => Promise<string | null>;
};

export const useToiletTimerSessionStore = create<ToiletTimerSessionState>()(
  persist(
    (_set, get) => ({
      clearSession: async () => {
        const { session } = get();
        if (session) await persistTimerSession(session, null);
      },
      pauseSession: async (elapsedSeconds) => {
        const { session } = get();
        if (!session || session.isPaused) return;
        await persistTimerSession(session, {
          ...session,
          baseElapsedSeconds: Math.max(0, Math.floor(elapsedSeconds)),
          isPaused: true,
          lastResumedAt: null,
        });
      },
      resumeSession: async () => {
        const { session } = get();
        if (!session?.isPaused) return;
        await persistTimerSession(session, { ...session, isPaused: false, lastResumedAt: new Date().toISOString() });
      },
      session: null,
      setLiveActivityId: async (activityId) => {
        const { session } = get();
        if (session && session.liveActivityId !== activityId)
          await persistTimerSession(session, { ...session, liveActivityId: activityId });
      },
      startSession: async (startedAt) => {
        if (get().session) return null;
        const owner = authSessionContext.current();
        const id = `timer-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
        await persistTimerSession(null, {
          owner: owner ? { userId: owner.userId, profileId: owner.profileId } : null,
          id,
          baseElapsedSeconds: 0,
          isPaused: false,
          lastResumedAt: startedAt,
          liveActivityId: null,
          startedAt,
        });
        return id;
      },
    }),
    {
      name: 'xiaotidu-active-toilet-timer',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        session: state.session,
      }),
    },
  ),
);

export function ownsToiletTimer(session: ActiveToiletTimerSession, owner = authSessionContext.current()): boolean {
  return session.owner?.userId === owner?.userId && session.owner?.profileId === owner?.profileId;
}

export function getActiveToiletTimerElapsedSeconds(session: ActiveToiletTimerSession | null, now = new Date()): number {
  if (!session) {
    return 0;
  }

  if (session.isPaused || !session.lastResumedAt) {
    return Math.max(0, Math.floor(session.baseElapsedSeconds));
  }

  const lastResumedAt = new Date(session.lastResumedAt).getTime();
  const elapsedSinceResume = Number.isFinite(lastResumedAt)
    ? Math.max(0, Math.floor((now.getTime() - lastResumedAt) / 1000))
    : 0;

  return Math.max(0, Math.floor(session.baseElapsedSeconds + elapsedSinceResume));
}

/** Watch 必须等待持久化完成；相同 pause/resume 重放保持幂等。 */
export async function persistWatchTimerAction(
  sessionId: string,
  action: 'pause' | 'resume' | 'finish',
  elapsedSeconds: number,
) {
  const previous = useToiletTimerSessionStore.getState().session;
  if (!previous || previous.id !== sessionId) return;
  const next =
    action === 'finish'
      ? null
      : action === 'pause'
        ? { ...previous, baseElapsedSeconds: elapsedSeconds, isPaused: true, lastResumedAt: null }
        : previous.isPaused
          ? { ...previous, isPaused: false, lastResumedAt: new Date().toISOString() }
          : previous;
  await persistTimerSession(previous, next);
}

async function persistTimerSession(previous: ActiveToiletTimerSession | null, next: ActiveToiletTimerSession | null) {
  try {
    // persist middleware 的 setState 返回实际的 storage.setItem Promise。
    await useToiletTimerSessionStore.setState({ session: next });
  } catch (error) {
    if (useToiletTimerSessionStore.getState().session === next) {
      try {
        await useToiletTimerSessionStore.setState({ session: previous });
      } catch {
        /* 保留原错误，并恢复内存计时。 */
      }
    }
    throw error;
  }
  notifyLocalDataChanged();
}
