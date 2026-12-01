import { create } from 'zustand';

import { getReminderSettings, upsertReminderSettings } from '../../storage/repositories/reminderRepository';
import { defaultReminderSettings, normalizeReminderSettings } from './reminderLogic';
import {
  cancelReminderNotifications,
  confirmTrainingRemindersPaused,
  getReminderPermissionState,
  requestReminderPermission,
  syncReminderNotifications,
  type ReminderSchedule,
} from './notificationService';
import { type NotificationPermissionState, type ReminderSettings, type ReminderSettingsPatch } from './reminderTypes';

type SettingsUpdate = ReminderSettingsPatch | ((settings: ReminderSettings) => ReminderSettingsPatch | null);
type ReminderState = ReminderSchedule & {
  error: string | null;
  hasHydrated: boolean;
  hydrate: () => Promise<void>;
  isHydrating: boolean;
  isSyncing: boolean;
  permissionStatus: NotificationPermissionState;
  trainingPauseConfirmed: boolean;
  requestPermissionAndSync: () => Promise<void>;
  settings: ReminderSettings;
  syncSchedule: () => Promise<void>;
  retrySave: (() => Promise<void>) | null;
  updateSettings: (update: SettingsUpdate, askPermission?: boolean) => Promise<void>;
};

const emptySchedule: ReminderSchedule = { scheduledCount: 0, nextReminderAt: null };
// 设置持久化、权限与原生排程共用队列，避免旧排程在关闭开关后重新写入。
let queue: Promise<void> = Promise.resolve();
let pending = 0;

export const useReminderStore = create<ReminderState>((set, get) => {
  function enqueue(action: () => Promise<void | false>) {
    pending += 1;
    set({ isSyncing: true });
    queue = queue.then(async () => {
      try {
        if ((await action()) !== false) set({ error: null });
      } catch (error) {
        set({ error: error instanceof Error ? error.message : '提醒更新失败，请重试。', ...emptySchedule });
      } finally {
        pending -= 1;
        set({ isSyncing: pending > 0 });
      }
    });
    return queue;
  }

  async function sync(askPermission = false) {
    set({ trainingPauseConfirmed: false });
    let permission = await getReminderPermissionState();
    if (askPermission && (permission === 'unknown' || permission === 'denied')) {
      permission = await requestReminderPermission();
    }
    set({ permissionStatus: permission });
    if (permission !== 'granted') {
      await cancelReminderNotifications();
      set(emptySchedule);
    } else {
      set(await syncReminderNotifications(get().settings));
    }
    if (!get().settings.kegelEnabled) {
      await confirmTrainingRemindersPaused();
      set({ trainingPauseConfirmed: true });
    }
  }

  async function loadSettings() {
    if (get().hasHydrated) return;
    set({ isHydrating: true });
    try {
      set({ settings: await getReminderSettings(), hasHydrated: true });
    } finally {
      set({ isHydrating: false });
    }
  }

  function updateSettings(update: SettingsUpdate, askPermission = false, retrying?: () => Promise<void>) {
    return enqueue(async () => {
      // 等前面的设置写完，再判断这次重试是否还对应当前失败的改动。
      if (retrying && get().retrySave !== retrying) return false;
      await loadSettings();
      const patch = typeof update === 'function' ? update(get().settings) : update;
      if (!patch) return false;
      const settings = normalizeReminderSettings({
        ...get().settings,
        ...patch,
        updatedAt: new Date().toISOString(),
      });
      try {
        await upsertReminderSettings(settings);
      } catch (error) {
        const retry = (): Promise<void> => updateSettings(update, askPermission, retry);
        set({ retrySave: retry });
        throw error;
      }
      set({ settings, retrySave: null });
      await sync(askPermission);
    });
  }

  return {
    ...emptySchedule,
    error: null,
    hasHydrated: false,
    isHydrating: false,
    isSyncing: false,
    permissionStatus: 'unknown',
    trainingPauseConfirmed: false,
    retrySave: null,
    settings: defaultReminderSettings,
    hydrate: () =>
      enqueue(async () => {
        await loadSettings();
        await sync();
      }),
    requestPermissionAndSync: () =>
      enqueue(async () => {
        await loadSettings();
        await sync(true);
      }),
    syncSchedule: () =>
      enqueue(async () => {
        await loadSettings();
        await sync();
      }),
    updateSettings,
  };
});
