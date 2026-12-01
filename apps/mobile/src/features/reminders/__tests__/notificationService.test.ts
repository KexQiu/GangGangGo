import { beforeEach, expect, it, vi } from 'vitest';
import {
  confirmTrainingRemindersPaused,
  getReminderPermissionState,
  openReminderNotificationSettings,
  requestReminderPermission,
  syncReminderNotifications,
} from '../notificationService';
import { defaultReminderSettings } from '../reminderLogic';

const mocks = vi.hoisted(() => ({
  schedule: vi.fn(),
  next: vi.fn(),
  list: vi.fn(),
  cancel: vi.fn(),
  platform: { OS: 'ios' },
  channel: vi.fn(),
  permission: vi.fn(),
  request: vi.fn(),
  linking: { openURL: vi.fn(), openSettings: vi.fn() },
}));
vi.mock('react-native', () => ({ Linking: mocks.linking, Platform: mocks.platform }));
vi.mock('expo-notifications', () => ({
  setNotificationHandler: vi.fn(),
  scheduleNotificationAsync: mocks.schedule,
  getNextTriggerDateAsync: mocks.next,
  getAllScheduledNotificationsAsync: mocks.list,
  cancelScheduledNotificationAsync: mocks.cancel,
  getPermissionsAsync: mocks.permission,
  requestPermissionsAsync: mocks.request,
  setNotificationChannelAsync: mocks.channel,
  AndroidImportance: { DEFAULT: 3 },
  IosAuthorizationStatus: { PROVISIONAL: 3 },
  SchedulableTriggerInputTypes: { DAILY: 'daily', DATE: 'date' },
}));
const settings = { ...defaultReminderSettings, sedentaryEnabled: true, kegelEnabled: true };
beforeEach(() => {
  vi.resetAllMocks();
  mocks.platform.OS = 'ios';
  mocks.list.mockResolvedValue([
    { identifier: 'old-reminder', content: { data: { app: 'xiaotidu', kind: 'sedentary' } } },
    { identifier: 'toilet-stage', content: { data: { app: 'xiaotidu', kind: 'toilet' } } },
  ]);
  mocks.next.mockResolvedValue(new Date(2026, 8, 29, 10).getTime());
});

it.each(['daily', 'calendar'])(
  'retains correct %s slots on foreground, fixing only changed or missing reminders',
  async (type) => {
    await syncReminderNotifications(settings);
    const requests = mocks.schedule.mock.calls.map(([item]) => ({
      ...item,
      trigger:
        type === 'daily'
          ? item.trigger
          : {
              type,
              repeats: true,
              dateComponents: { hour: item.trigger.hour, minute: item.trigger.minute },
            },
    }));
    mocks.list.mockResolvedValue(requests);
    mocks.schedule.mockClear();
    mocks.cancel.mockClear();
    await syncReminderNotifications(settings);
    expect(mocks.cancel).not.toHaveBeenCalled();
    expect(mocks.schedule).not.toHaveBeenCalled();
    requests[0].content = { ...requests[0].content, body: '旧文案' };
    const missing = requests.pop()!;
    await syncReminderNotifications(settings);
    expect(mocks.cancel.mock.calls).toEqual([[requests[0].identifier]]);
    expect(mocks.schedule.mock.calls.map(([item]) => item.identifier)).toEqual([
      requests[0].identifier,
      missing.identifier,
    ]);
    mocks.schedule.mockClear();
    await syncReminderNotifications({ ...settings, kegelEnabled: false, sedentaryEnabled: false });
    expect(mocks.schedule).not.toHaveBeenCalled();
    expect(mocks.cancel).toHaveBeenCalledTimes(requests.length + 1);
  },
);

it('distinguishes blocked and requestable permissions and creates the Android channel before the system prompt', async () => {
  mocks.platform.OS = 'android';
  mocks.permission.mockResolvedValueOnce({ status: 'denied', canAskAgain: false });
  expect(await getReminderPermissionState()).toBe('blocked');
  mocks.permission.mockResolvedValueOnce({ status: 'denied', canAskAgain: true });
  expect(await getReminderPermissionState()).toBe('denied');
  mocks.request.mockResolvedValue({ granted: true });
  expect(await requestReminderPermission()).toBe('granted');
  expect(mocks.channel.mock.invocationCallOrder[0]).toBeLessThan(mocks.request.mock.invocationCallOrder[0]);
});

it('opens iOS notification settings directly and falls back to app settings when needed', async () => {
  await openReminderNotificationSettings();
  expect(mocks.linking.openURL).toHaveBeenCalledWith('app-settings:notifications');
  expect(mocks.linking.openSettings).not.toHaveBeenCalled();
  mocks.linking.openURL.mockRejectedValueOnce(new Error('unavailable'));
  await openReminderNotificationSettings();
  mocks.platform.OS = 'android';
  await openReminderNotificationSettings();
  expect(mocks.linking.openSettings).toHaveBeenCalledTimes(2);
});

it('uses bounded daily repeating slots, with no finite DATE window', async () => {
  const result = await syncReminderNotifications(settings);
  expect(result.scheduledCount).toBe(13);
  expect(result.nextReminderAt).toBe(new Date(2026, 8, 29, 10).getTime());
  expect(
    mocks.schedule.mock.calls.every(([request]) => request.trigger.type === 'daily' && !('date' in request.trigger)),
  ).toBe(true);
  expect(mocks.cancel.mock.calls).toEqual([['old-reminder']]);
});

it('continues to use the same recurring slots on day three and after a month', async () => {
  await syncReminderNotifications(settings);
  const first = mocks.schedule.mock.calls.map(([request]) => request);
  for (const day of [3, 31]) {
    mocks.schedule.mockClear();
    mocks.next.mockResolvedValue(new Date(2026, 8, 29 + day, 10).getTime());
    const result = await syncReminderNotifications(settings);
    expect(mocks.schedule.mock.calls.map(([request]) => request)).toEqual(first);
    expect(result.nextReminderAt).toBe(new Date(2026, 8, 29 + day, 10).getTime());
  }
});

it('reports a scheduling failure and clears the partial plan', async () => {
  mocks.schedule.mockRejectedValueOnce(new Error('native scheduler failed'));
  await expect(syncReminderNotifications(settings)).rejects.toThrow('native scheduler failed');
  expect(mocks.cancel.mock.calls).toEqual([['old-reminder'], [mocks.schedule.mock.calls[0][0].identifier]]);
});

it('verifies that training notifications are gone and preserves other reminders if cancellation fails', async () => {
  const request = (kind: string) => ({
    identifier: kind,
    content: { data: { app: 'xiaotidu', kind } },
  });
  mocks.list.mockResolvedValue([request('kegel'), request('sedentary'), request('toilet')]);
  mocks.cancel.mockRejectedValueOnce(new Error('OS refused'));
  await expect(syncReminderNotifications({ ...settings, kegelEnabled: false })).rejects.toThrow('OS refused');
  expect(mocks.cancel.mock.calls).toEqual([['kegel']]);
  await expect(confirmTrainingRemindersPaused()).rejects.toThrow('仍有训练提醒');
  mocks.list.mockResolvedValue([request('sedentary'), request('toilet')]);
  await expect(confirmTrainingRemindersPaused()).resolves.toBeUndefined();
});

it('does not report success when the system cannot calculate any next trigger', async () => {
  mocks.next.mockResolvedValueOnce(null);
  await expect(syncReminderNotifications(settings)).rejects.toThrow('下次提醒');
});
