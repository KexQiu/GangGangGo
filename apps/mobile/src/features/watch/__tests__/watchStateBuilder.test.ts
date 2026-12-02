import { beforeEach, expect, it, vi } from 'vitest';
import { createDefaultTrainingPreferences } from '@xiaotidu/contracts';
import { authSessionContext } from '../../../api/sessionContext';
import { buildWatchTodayState, getWatchTodayPreview } from '../watchStateBuilder';
import { nextWatchStateRevision } from '../watchStateRevision';
const habits = vi.hoisted(() => ({
  hasHydrated: true,
  checkIns: [],
  row: null as null | { updatedAt: string; bowel: string },
}));
const state = vi.hoisted(() => ({ preferences: null as unknown, hasHydrated: true, completed: 0 }));
vi.mock('../../training/trainingPreferencesStore', () => ({ useTrainingPreferencesStore: { getState: () => state } }));
vi.mock('../../account/authStore', () => ({ useAuthStore: { getState: () => ({ accessToken: 'A' }) } }));
vi.mock('../../account/accountModel', () => ({ canAccessFeature: () => true }));
vi.mock('../../account/accountQueryService', () => ({
  getCachedCurrentUser: () => ({ id: 'A' }),
  getCachedEntitlements: () => ({}),
}));
vi.mock('../../habits/habitStore', () => ({
  getHabitCheckInForDate: () => habits.row,
  useHabitStore: { getState: () => habits },
}));
vi.mock('../../training/trainingStore', () => ({
  getTodayCompletedTrainingCount: () => state.completed,
  useTrainingStore: { getState: () => ({ sessions: [] }) },
}));
vi.mock('../../toilet/toiletStore', () => ({
  getTodayToiletSessionCount: () => 0,
  useToiletStore: { getState: () => ({ sessions: [] }) },
}));
vi.mock('../../toilet/toiletTimerSessionStore', () => ({
  getActiveToiletTimerElapsedSeconds: () => 0,
  useToiletTimerSessionStore: { getState: () => ({ session: null }) },
}));
vi.mock('../watchStateRevision', () => ({ nextWatchStateRevision: vi.fn(() => 1) }));
beforeEach(() => {
  state.preferences = createDefaultTrainingPreferences();
  state.hasHydrated = true;
  habits.hasHydrated = true;
  habits.row = null;
  state.completed = 1;
  authSessionContext.activate({
    generation: authSessionContext.beginTransition(),
    userId: 'A',
    profileId: 'profile-A',
    accessToken: 'A',
  });
});
it('can show today on the phone without allocating a transfer revision', () => {
  vi.mocked(nextWatchStateRevision).mockClear();
  const now = new Date();
  const preview = getWatchTodayPreview(now);
  expect(nextWatchStateRevision).not.toHaveBeenCalled();
  expect(buildWatchTodayState(now)).toEqual({ ...preview, revision: 1 });
  expect(nextWatchStateRevision).toHaveBeenCalledOnce();
});

it('sends actual personal parameters and only enables an explicitly chosen target', () => {
  expect(buildWatchTodayState().training).toEqual({ target: null, done: false, completedSets: 1 });
  const preferences = createDefaultTrainingPreferences();
  preferences.dailyTarget = 2;
  preferences.presets.quick = { contractSeconds: 1, relaxSeconds: 8, repetitions: 3 };
  state.preferences = preferences;
  const result = buildWatchTodayState();
  expect(result.trainingModes.find((mode) => mode.id === 'quick')).toEqual({
    id: 'quick',
    holdSeconds: 1,
    restSeconds: 8,
    rounds: 3,
  });
  expect(result.training.done).toBe(false);
  state.completed = 2;
  expect(buildWatchTodayState().training.done).toBe(true);
});
it('keeps Watch actions unavailable until the current profile configuration is loaded', () => {
  state.hasHydrated = false;
  expect(buildWatchTodayState().canUseActions).toBe(false);
  state.hasHydrated = true;
  expect(buildWatchTodayState().canUseActions).toBe(true);
});

it('sends a revision only for loaded editable habits and keeps specific tiers off the Watch snapshot', () => {
  expect(buildWatchTodayState().habits.recordVersion).toBe('empty');
  habits.row = { bowel: 'not_today', updatedAt: '2026-12-01T01:23:45.678Z' };
  expect(buildWatchTodayState().habits).toEqual({
    bowelDone: true,
    waterDone: false,
    fiberDone: false,
    movementDone: false,
    completion: 1,
    recordVersion: habits.row.updatedAt,
    fieldVersions: {},
  });
  habits.hasHydrated = false;
  expect(buildWatchTodayState().habits.recordVersion).toBeUndefined();
  habits.hasHydrated = true;
  state.hasHydrated = false;
  expect(buildWatchTodayState().habits.recordVersion).toBeUndefined();
});
