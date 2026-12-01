import * as Notifications from 'expo-notifications';
import { Linking, Platform } from 'react-native';

import { getSedentaryReminderTimes, getKegelReminderTimesOutsideQuietHours, getReminderCopy } from './reminderLogic';
import { type NotificationPermissionState, type ReminderKind, type ReminderSettings } from './reminderTypes';

const NOTIFICATION_APP_KEY = 'xiaotidu';
const NOTIFICATION_CHANNEL_ID = 'health-reminders';

let notificationHandlerConfigured = false;

export async function openReminderNotificationSettings() {
  if (Platform.OS === 'ios') {
    // The UIKit notification settings URL is available from iOS 15.4.
    try {
      await Linking.openURL('app-settings:notifications');
      return;
    } catch {
      // Older system versions can still open the app's settings.
    }
  }
  await Linking.openSettings();
}

export function configureNotificationHandler() {
  if (notificationHandlerConfigured) {
    return;
  }

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: false,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });

  notificationHandlerConfigured = true;
}

export async function getReminderPermissionState(): Promise<NotificationPermissionState> {
  try {
    const permission = await Notifications.getPermissionsAsync();
    return permissionState(permission);
  } catch {
    return 'unknown';
  }
}

export async function requestReminderPermission(): Promise<NotificationPermissionState> {
  try {
    await ensureAndroidNotificationChannel();
    const permission = await Notifications.requestPermissionsAsync({
      ios: {
        allowAlert: true,
        allowBadge: false,
        allowSound: false,
      },
    });

    return permissionState(permission);
  } catch {
    return 'unknown';
  }
}

export type ReminderSchedule = { scheduledCount: number; nextReminderAt: number | null };

export async function syncReminderNotifications(settings: ReminderSettings): Promise<ReminderSchedule> {
  configureNotificationHandler();
  let nextReminderAt: number | null = null;
  const groups: Array<[ReminderKind, string[]]> = [
    ['kegel', settings.kegelEnabled ? getKegelReminderTimesOutsideQuietHours(settings) : []],
    ['sedentary', getSedentaryReminderTimes(settings)],
  ];
  const plan = new Map<string, { kind: ReminderKind; trigger: Notifications.DailyTriggerInput }>();
  for (const [kind, times] of groups) {
    for (const time of times) {
      const [hour, minute] = time.split(':').map(Number);
      plan.set(`xiaotidu-${kind}-${time}`, {
        kind,
        trigger: {
          channelId: NOTIFICATION_CHANNEL_ID,
          hour,
          minute,
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
        },
      });
    }
  }
  const attemptedSlots = new Set<string>();
  try {
    if (plan.size) await ensureAndroidNotificationChannel();
    const retained = new Set<string>();
    for (const request of await listReminderNotifications()) {
      const slot = plan.get(request.identifier);
      if (slot) {
        const copy = getReminderCopy(slot.kind, settings.privacyMode);
        if (
          request.content.data?.kind === slot.kind &&
          request.content.title === copy.title &&
          request.content.body === copy.body &&
          matchesDailyTime(request.trigger, slot.trigger)
        ) {
          retained.add(request.identifier);
          continue;
        }
      }
      await Notifications.cancelScheduledNotificationAsync(request.identifier);
    }
    for (const [identifier, { kind, trigger }] of plan) {
      if (!retained.has(identifier)) {
        attemptedSlots.add(identifier);
        await scheduleReminderNotification(kind, settings, { identifier, trigger });
      }
      const next = await Notifications.getNextTriggerDateAsync(trigger);
      if (next === null || !Number.isFinite(next)) throw new Error('系统没有返回下次提醒的时间，可以再试一次。');
      nextReminderAt = Math.min(nextReminderAt ?? next, next);
    }
    return { scheduledCount: plan.size, nextReminderAt };
  } catch (error) {
    // 仅回滚本次新安排的通知，已经生效的其他提醒继续按原计划发送。
    await Promise.allSettled([...attemptedSlots].map((id) => Notifications.cancelScheduledNotificationAsync(id)));
    throw error;
  }
}

function matchesDailyTime(
  actual: Notifications.NotificationTrigger | Notifications.CalendarNotificationTrigger,
  expected: Notifications.DailyTriggerInput,
) {
  if (!actual || !('type' in actual)) return false;
  if (actual.type === 'daily')
    return (
      actual.hour === expected.hour && actual.minute === expected.minute && actual.channelId === expected.channelId
    );
  if (actual.type !== 'calendar' || !actual.repeats || !('dateComponents' in actual)) return false;
  const { dateComponents } = actual;
  return (
    dateComponents.hour === expected.hour &&
    dateComponents.minute === expected.minute &&
    dateComponents.weekday == null &&
    dateComponents.day == null &&
    dateComponents.month == null &&
    dateComponents.year == null
  );
}

async function listReminderNotifications() {
  const scheduledNotifications = await Notifications.getAllScheduledNotificationsAsync();
  return scheduledNotifications.filter((notification) => {
    const data = notification.content.data;
    return data && data.app === NOTIFICATION_APP_KEY && (data.kind === 'kegel' || data.kind === 'sedentary');
  });
}

export async function confirmTrainingRemindersPaused(): Promise<void> {
  const scheduled = await listReminderNotifications();
  if (scheduled.some((request) => request.content.data?.kind === 'kegel')) {
    throw new Error('系统仍有训练提醒待发送，请重试暂停。');
  }
}

export async function cancelReminderNotifications(): Promise<void> {
  const appNotifications = await listReminderNotifications();
  await Promise.all(
    appNotifications.map((notification) => Notifications.cancelScheduledNotificationAsync(notification.identifier)),
  );
}

type ScheduleReminderOptions = {
  identifier: string;
  trigger: Notifications.NotificationTriggerInput;
};

async function scheduleReminderNotification(
  kind: ReminderKind,
  settings: ReminderSettings,
  options: ScheduleReminderOptions,
) {
  const copy = getReminderCopy(kind, settings.privacyMode);

  await Notifications.scheduleNotificationAsync({
    content: {
      body: copy.body,
      data: {
        app: NOTIFICATION_APP_KEY,
        kind,
      },
      sound: false,
      title: copy.title,
    },
    identifier: options.identifier,
    trigger: options.trigger,
  });
}

async function ensureAndroidNotificationChannel(): Promise<void> {
  if (Platform.OS !== 'android') {
    return;
  }

  await Notifications.setNotificationChannelAsync(NOTIFICATION_CHANNEL_ID, {
    description: '小训练和活动提醒',
    enableVibrate: true,
    importance: Notifications.AndroidImportance.DEFAULT,
    name: '健康提醒',
    showBadge: false,
    vibrationPattern: [0, 180, 80, 180],
  });
}

function permissionState(permission: Notifications.NotificationPermissionsStatus): NotificationPermissionState {
  if (permission.granted || permission.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL)
    return 'granted';
  if (permission.status !== 'denied') return 'unknown';
  return permission.canAskAgain === false ? 'blocked' : 'denied';
}
