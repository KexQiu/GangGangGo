import {
  createDefaultTrainingPreferences,
  trainingPreferencesSchema,
  type TrainingPreferences,
} from '@xiaotidu/contracts';
import { create } from 'zustand';
import { authSessionContext } from '../../api/sessionContext';
import { initializeDatabase } from '../../storage/db';
import { getActiveLocalProfileId } from '../../storage/localDataProfile';
import { commitLocalMutation } from '../../storage/localMutation';
import { enqueueDataMutation } from '../../storage/dataSyncOutbox';
import { notifyLocalDataChanged } from '../sync/localDataEvents';

type PreferencePatch = Partial<TrainingPreferences>;
type State = {
  preferences: TrainingPreferences;
  hasHydrated: boolean;
  error: string | null;
  hydrate: (refresh?: boolean) => Promise<void>;
  reset: () => void;
  update: (change: PreferencePatch | ((current: TrainingPreferences) => PreferencePatch | null)) => Promise<void>;
};
let revision = 0;
let reading: Promise<void> | null = null;
export const useTrainingPreferencesStore = create<State>((set) => ({
  preferences: createDefaultTrainingPreferences(),
  hasHydrated: false,
  error: null,
  reset: () => {
    revision += 1;
    reading = null;
    set({ preferences: createDefaultTrainingPreferences(), hasHydrated: false, error: null });
  },
  hydrate: (refresh = false) => {
    if (reading && !refresh) return reading;
    const version = revision;
    const generation = authSessionContext.getGeneration();
    const current = () => version === revision && authSessionContext.isGenerationCurrent(generation);
    const request = (reading ?? Promise.resolve())
      .then(async () => {
        if (!current()) return;
        try {
          const db = await initializeDatabase();
          const profileId = await getActiveLocalProfileId();
          const row = await db.getFirstAsync<{ value_json: string }>(
            'SELECT value_json FROM training_preferences WHERE profile_id = $profileId;',
            { $profileId: profileId },
          );
          if (!current()) return;
          set({
            preferences: row
              ? trainingPreferencesSchema.parse(JSON.parse(row.value_json))
              : createDefaultTrainingPreferences(),
            hasHydrated: true,
            error: null,
          });
        } catch (error) {
          if (current())
            set({ error: error instanceof Error ? error.message : '训练设置读取失败', hasHydrated: false });
        }
      })
      .finally(() => {
        if (reading === request) reading = null;
      });
    reading = request;
    return request;
  },
  update: async (change) => {
    const generation = authSessionContext.captureLocalGeneration();
    const result = await commitLocalMutation({ generation }, async (db, profileId) => {
      const row = await db.getFirstAsync<{ value_json: string }>(
        'SELECT value_json FROM training_preferences WHERE profile_id = $profileId;',
        { $profileId: profileId },
      );
      const stored = row ? JSON.parse(row.value_json) : createDefaultTrainingPreferences();
      const patch = typeof change === 'function' ? change(trainingPreferencesSchema.parse(stored)) : change;
      if (!patch) return null;
      const value = trainingPreferencesSchema.parse({ ...stored, ...patch });
      const now = new Date().toISOString();
      await db.runAsync(
        `INSERT INTO training_preferences (profile_id, value_json, updated_at, sync_version)
        VALUES ($profileId, $value, $now, 0) ON CONFLICT(profile_id) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at;`,
        { $profileId: profileId, $value: JSON.stringify(value), $now: now },
      );
      await enqueueDataMutation(
        { entityType: 'training_preferences', entityId: 'preferences', operation: 'upsert', payload: value },
        db,
        profileId,
      );
      return value;
    });
    if (result.status === 'saved' && result.value && authSessionContext.isGenerationCurrent(generation)) {
      revision += 1;
      reading = null;
      set({ preferences: result.value, hasHydrated: true, error: null });
      notifyLocalDataChanged();
    }
  },
}));
