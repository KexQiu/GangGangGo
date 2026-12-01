import { Alert } from 'react-native';
import { openReminderNotificationSettings } from '../notificationService';
import { nextQuietRange, shiftQuietRange } from '../reminderPresentation';
import { useReminderStore } from '../reminderStore';
import type { QuietHoursRange } from '../reminderTypes';

export function useReminderScreen() {
  const state = useReminderStore();
  const { settings, updateSettings, permissionStatus } = state;
  const needsPermission = (settings.kegelEnabled || settings.sedentaryEnabled) && permissionStatus !== 'granted';

  async function openNotifications() {
    if (permissionStatus !== 'blocked') return state.requestPermissionAndSync();
    try {
      await openReminderNotificationSettings();
    } catch {
      Alert.alert('系统设置没打开', '可以在手机的设置里找到小提督，打开通知。');
    }
  }

  function addQuietRange(kind: 'custom' | 'lunch') {
    void updateSettings(({ quietHoursRanges }) => {
      const range = nextQuietRange(quietHoursRanges, kind);
      return range ? { quietHoursRanges: [...quietHoursRanges, range] } : null;
    });
  }

  function applyQuietPreset(ranges: readonly QuietHoursRange[]) {
    void updateSettings({ quietHoursRanges: ranges.map((range) => ({ ...range })) });
  }

  function removeQuietRange(rangeId: string) {
    void updateSettings(({ quietHoursRanges }) => ({
      quietHoursRanges: quietHoursRanges.filter((range) => range.id !== rangeId),
    }));
  }

  function moveQuietRangeTime(rangeId: string, field: 'end' | 'start', minutes: number) {
    void updateSettings(({ quietHoursRanges }) => {
      const ranges = shiftQuietRange(quietHoursRanges, rangeId, field, minutes);
      return ranges ? { quietHoursRanges: ranges } : null;
    });
  }

  return {
    ...state,
    addQuietRange,
    applyQuietPreset,
    moveQuietRangeTime,
    needsPermission,
    openNotifications,
    removeQuietRange,
    setKegelEnabled: (enabled: boolean) => updateSettings({ kegelEnabled: enabled }, enabled),
    setSedentaryEnabled: (enabled: boolean) => updateSettings({ sedentaryEnabled: enabled }, enabled),
  };
}
