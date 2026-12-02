import { useTrainingPreferencesStore } from '../training/trainingPreferencesStore';
import { authSessionContext } from '../../api/sessionContext';
import { canAccessFeature } from '../account/accountModel';
import { getCachedCurrentUser, getCachedEntitlements } from '../account/accountQueryService';
import { useAuthStore } from '../account/authStore';
import { calculateHabitCompletion, createEmptyHabitCheckIn, getLocalDateKey } from '../habits/habitLogic';
import { getHabitCheckInForDate, useHabitStore } from '../habits/habitStore';
import { getTodayToiletSessionCount, useToiletStore } from '../toilet/toiletStore';
import { getActiveToiletTimerElapsedSeconds, useToiletTimerSessionStore } from '../toilet/toiletTimerSessionStore';
import { getToiletTimerStage } from '../toilet/toiletLogic';
import { trainingPresets } from '../training/presets';
import { getTodayCompletedTrainingCount, useTrainingStore } from '../training/trainingStore';
import { type WatchTodayState } from './watchTypes';
import { nextWatchStateRevision } from './watchStateRevision';

export function buildWatchTodayState(now = new Date()): WatchTodayState {
  return { ...getWatchTodayPreview(now), revision: nextWatchStateRevision() };
}

export function getWatchTodayPreview(now = new Date()): Omit<WatchTodayState, 'revision'> {
  const date = getLocalDateKey(now);
  const preferences = useTrainingPreferencesStore.getState().preferences;
  const trainingTarget = preferences.dailyTarget;
  const auth = useAuthStore.getState();
  const user = getCachedCurrentUser();
  const entitlements = getCachedEntitlements();
  const habits = useHabitStore.getState();
  const trainingSessions = useTrainingStore.getState().sessions;
  const toiletSessions = useToiletStore.getState().sessions;
  const toiletSession = useToiletTimerSessionStore.getState().session;
  const storedCheckIn = getHabitCheckInForDate(habits.checkIns, date);
  const checkIn = storedCheckIn ?? createEmptyHabitCheckIn(date);
  const completedSets = getTodayCompletedTrainingCount(trainingSessions, now);
  const toiletSessionCount = getTodayToiletSessionCount(toiletSessions, now);
  const owner = authSessionContext.current();
  const isLoggedIn = Boolean(auth.accessToken && user && owner?.userId === user.id);
  const canUseActions =
    isLoggedIn && useTrainingPreferencesStore.getState().hasHydrated && canAccessFeature(entitlements, 'watchActions');
  const elapsedSeconds = getActiveToiletTimerElapsedSeconds(toiletSession, now);
  const ownsTimer =
    toiletSession?.owner?.userId === owner?.userId && toiletSession?.owner?.profileId === owner?.profileId;
  const isRunning = canUseActions && Boolean(toiletSession) && ownsTimer;

  return {
    schemaVersion: 6,
    account: {
      isLoggedIn,
      owner: isLoggedIn && owner ? { userId: owner.userId, profileId: owner.profileId } : null,
      nickname: user?.nickname ?? null,
    },
    canUseActions,
    date,
    generatedAt: now.toISOString(),
    habits: {
      ...(canUseActions && habits.hasHydrated
        ? { recordVersion: storedCheckIn?.updatedAt ?? 'empty', fieldVersions: storedCheckIn?.watchVersions ?? {} }
        : {}),
      bowelDone: Boolean(checkIn.bowel),
      completion: clampHabitCompletion(calculateHabitCompletion(checkIn)),
      fiberDone: Boolean(checkIn.fiber),
      movementDone: Boolean(checkIn.movement),
      waterDone: Boolean(checkIn.water),
    },
    pendingEventCount: 0,
    toilet: {
      elapsedSeconds: isRunning ? elapsedSeconds : 0,
      isPaused: isRunning ? (toiletSession?.isPaused ?? false) : false,
      isRunning,
      sessionCount: toiletSessionCount,
      sessionId: isRunning ? (toiletSession?.id ?? null) : null,
      stage: isRunning ? getToiletTimerStage(elapsedSeconds) : null,
    },
    training: {
      completedSets,
      target: trainingTarget,
      done: trainingTarget !== null && completedSets >= trainingTarget,
    },
    trainingModes: trainingPresets.map((preset) => ({
      holdSeconds: preferences.presets[preset.id].contractSeconds,
      id: preset.id,
      restSeconds: preferences.presets[preset.id].relaxSeconds,
      rounds: preferences.presets[preset.id].repetitions,
    })),
  };
}

function clampHabitCompletion(value: number): WatchTodayState['habits']['completion'] {
  return Math.max(0, Math.min(4, value)) as WatchTodayState['habits']['completion'];
}
