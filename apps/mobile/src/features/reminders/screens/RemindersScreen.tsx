import { QuietRangeEditor, SegmentOption, SettingHeader } from '../sections/ReminderSections';
import { areQuietRangesEqual, formatRange, getReminderSummary } from '../reminderPresentation';
import { kegelReminderCounts, quietOptions } from '../reminderPresets';
import { useReminderScreen } from '../hooks/useReminderScreen';
import { createStyles } from '../styles/remindersStyles';
import { Bell, BellRing, Check, Coffee, Moon, PersonStanding, Plus, ShieldCheck } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';

import { AppButton } from '../../../components/AppButton';
import { AppCard } from '../../../components/AppCard';
import { AppTopBar } from '../../../components/AppTopBar';
import { PageHeader } from '../../../components/PageHeader';
import { Screen } from '../../../components/Screen';
import {
  DEFAULT_LUNCH_QUIET_HOURS_END,
  DEFAULT_LUNCH_QUIET_HOURS_START,
  getKegelTimesForCount,
  getQuietHoursLabel,
  MAX_QUIET_HOURS_RANGES,
  SEDENTARY_INTERVAL_OPTIONS,
} from '../../../features/reminders/reminderLogic';
import { FlowerLiftIcon } from '../../../features/training/FlowerLiftIcon';
import { routes } from '../../../navigation/routes';
import { useAppTheme } from '../../../theme/themeProvider';

export default function RemindersScreen() {
  const { colors } = useAppTheme();
  const styles = createStyles(colors);
  const {
    addQuietRange,
    applyQuietPreset,
    error,
    hasHydrated,
    hydrate,
    isSyncing,
    moveQuietRangeTime,
    needsPermission,
    permissionStatus,
    removeQuietRange,
    openNotifications,
    retrySave,
    scheduledCount,
    setKegelEnabled,
    setSedentaryEnabled,
    settings,
    nextReminderAt,
    syncSchedule,
    updateSettings,
  } = useReminderScreen();
  const lunchAdded = settings.quietHoursRanges.some(
    (range) => range.start === DEFAULT_LUNCH_QUIET_HOURS_START && range.end === DEFAULT_LUNCH_QUIET_HOURS_END,
  );
  const rangesFull = settings.quietHoursRanges.length >= MAX_QUIET_HOURS_RANGES;
  const remindersOn = settings.kegelEnabled || settings.sedentaryEnabled;
  const summary = getReminderSummary({
    error,
    isSyncing,
    needsPermission,
    nextReminderAt,
    remindersOn,
    saveFailed: Boolean(retrySave),
    scheduledCount,
  });
  if (!hasHydrated) {
    return (
      <Screen>
        <AppTopBar fallbackHref={routes.settings} title="提醒设置" />
        <AppCard style={styles.settingsCard}>
          <Text accessibilityLiveRegion="polite" style={styles.summaryTitle}>
            {error ? '没能读到你的提醒设置' : '正在读取提醒设置…'}
          </Text>
          {error ? (
            <AppButton onPress={() => void hydrate()} variant="secondary">
              重新读取
            </AppButton>
          ) : null}
        </AppCard>
      </Screen>
    );
  }

  return (
    <Screen>
      <AppTopBar fallbackHref={routes.settings} title="提醒设置" />

      <PageHeader title="提醒小秘书" />

      <AppCard muted style={styles.summaryCard}>
        <View style={styles.summaryIcon}>
          <BellRing color={colors.privacy} size={28} strokeWidth={2.4} />
        </View>
        <View style={styles.summaryCopy}>
          <Text style={styles.summaryTitle}>{summary.title}</Text>
          <Text style={styles.summaryText}>{summary.body}</Text>
        </View>
      </AppCard>

      {needsPermission ? (
        <AppCard style={styles.permissionCard}>
          <View style={styles.permissionHeader}>
            <ShieldCheck color={colors.info} size={22} strokeWidth={2.4} />
            <View style={styles.permissionCopy}>
              <Text style={styles.permissionTitle}>
                {permissionStatus === 'blocked' ? '手机里关着小提督的通知' : '允许小提督发通知'}
              </Text>
              <Text style={styles.permissionText}>
                {permissionStatus === 'blocked'
                  ? '在手机设置里找到小提督，进入「通知」，打开「允许通知」。回来后会自动更新。'
                  : '你可以先选好时间，想收到提醒时再打开通知。'}
              </Text>
            </View>
          </View>
          <AppButton disabled={isSyncing} onPress={() => void openNotifications()} style={styles.permissionButton}>
            {permissionStatus === 'blocked' ? '去系统设置' : '打开通知'}
          </AppButton>
        </AppCard>
      ) : null}

      {error || retrySave ? (
        <AppCard style={styles.errorCard}>
          <Text accessibilityRole="alert" style={styles.errorText}>
            {retrySave ? '刚才选的设置没存下来，再试一次就好。' : '手机没能安排好提醒，请再试一次。'}
          </Text>
          <AppButton disabled={isSyncing} onPress={() => void (retrySave ?? syncSchedule)()} variant="secondary">
            {retrySave ? '重试保存' : '重试安排'}
          </AppButton>
        </AppCard>
      ) : null}

      <Text style={styles.groupTitle}>菊花抬提醒</Text>
      <AppCard style={styles.settingsCard}>
        <SettingHeader
          description="提醒只管时间。菊花抬是盆底肌的收缩和放松练习，练多少还得看自己的情况。"
          icon={FlowerLiftIcon}
          onValueChange={(enabled) => void setKegelEnabled(enabled)}
          title="到点小暗号"
          value={settings.kegelEnabled}
        />

        <Text style={styles.fieldLabel}>每天提醒几次？</Text>
        <View style={styles.segmentRow}>
          {kegelReminderCounts.map((count) => (
            <SegmentOption
              key={count}
              label={`${count} 次`}
              onPress={() => {
                void updateSettings({ kegelTimes: getKegelTimesForCount(count) });
              }}
              selected={settings.kegelTimes.length === count}
            />
          ))}
        </View>
        <Text style={styles.fieldNote}>暗号时间：{settings.kegelTimes.join('、')}</Text>
      </AppCard>

      <Text style={styles.groupTitle}>久坐提醒</Text>
      <AppCard style={styles.settingsCard}>
        <SettingHeader
          description="每天 09:00–21:00 按时钟提醒，不监测坐了多久。每段可提醒的时间开始后，先等你选的间隔，再发第一条。"
          icon={PersonStanding}
          onValueChange={(enabled) => void setSedentaryEnabled(enabled)}
          title="定时活动提醒"
          value={settings.sedentaryEnabled}
        />

        <Text style={styles.fieldLabel}>隔多久提醒一次？</Text>
        <View style={styles.segmentRow}>
          {SEDENTARY_INTERVAL_OPTIONS.map((interval) => (
            <SegmentOption
              key={interval}
              label={`${interval} 分钟`}
              onPress={() => {
                void updateSettings({ sedentaryIntervalMinutes: interval });
              }}
              selected={settings.sedentaryIntervalMinutes === interval}
            />
          ))}
        </View>
      </AppCard>

      <Text style={styles.fieldNote}>
        不用每天打开
        App，提醒也会重复。专注模式、省电设置或通知权限可能影响你能不能收到。回到小提督时，会再检查一遍提醒安排。
      </Text>

      <Text style={styles.groupTitle}>隐私和勿扰</Text>
      <AppCard style={styles.settingsCard}>
        <SettingHeader
          description="只换训练和久坐提醒的说法，让内容含蓄一点。好友通知、蹲会儿提醒，以及锁屏和灵动岛上的计时，照常显示。"
          icon={Bell}
          onValueChange={(enabled) => {
            void updateSettings({ privacyMode: enabled });
          }}
          title="用小暗号提醒训练和起身"
          value={settings.privacyMode}
        />

        <View style={styles.divider} />

        <View style={styles.quietHeader}>
          <View style={styles.quietIcon}>
            <Moon color={colors.info} size={20} strokeWidth={2.3} />
          </View>
          <View style={styles.quietCopy}>
            <Text style={styles.quietTitle}>勿扰时段</Text>
            <Text style={styles.quietText}>当前：{getQuietHoursLabel(settings)}</Text>
          </View>
        </View>

        <Text style={styles.fieldLabel}>快速设定</Text>
        <View style={styles.quietList}>
          {quietOptions.map((option) => {
            const selected = areQuietRangesEqual(settings.quietHoursRanges, option.ranges);

            return (
              <Pressable
                key={option.title}
                onPress={() => {
                  applyQuietPreset(option.ranges);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                style={({ pressed }) => [
                  styles.quietOption,
                  selected && styles.quietOptionSelected,
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.quietOptionText}>
                  <Text style={styles.quietOptionTitle}>{option.title}</Text>
                  <Text style={styles.quietOptionDescription}>
                    {option.ranges.length === 0
                      ? option.description
                      : `${option.ranges.map(formatRange).join('、')} · ${option.description}`}
                  </Text>
                </View>
                {selected ? <Check color={colors.primaryPressed} size={19} strokeWidth={2.4} /> : null}
              </Pressable>
            );
          })}
        </View>

        <View style={styles.manualQuietHeader}>
          <View style={styles.manualQuietCopy}>
            <Text style={styles.manualQuietTitle}>自定义勿扰时段</Text>
            <Text style={styles.manualQuietText}>
              可同时保留午休、夜间或其他自定义时间段，最多 {MAX_QUIET_HOURS_RANGES} 段。
            </Text>
          </View>
          <Text style={styles.manualQuietCount}>
            {settings.quietHoursRanges.length}/{MAX_QUIET_HOURS_RANGES}
          </Text>
        </View>

        {settings.quietHoursRanges.length === 0 ? (
          <View style={styles.quietEmpty}>
            <Coffee color={colors.textMuted} size={20} strokeWidth={2.3} />
            <Text style={styles.quietEmptyText}>现在没有设置勿扰。久坐提醒每天只在 09:00–21:00 之间发送。</Text>
          </View>
        ) : (
          <View style={styles.rangeList}>
            {settings.quietHoursRanges.map((range, index) => (
              <QuietRangeEditor
                key={range.id}
                index={index}
                onMove={(field, deltaMinutes) => {
                  moveQuietRangeTime(range.id, field, deltaMinutes);
                }}
                onRemove={() => {
                  removeQuietRange(range.id);
                }}
                range={range}
              />
            ))}
          </View>
        )}

        <View style={styles.addRangeRow}>
          <Pressable
            onPress={() => addQuietRange('lunch')}
            accessibilityRole="button"
            disabled={rangesFull || lunchAdded}
            accessibilityState={{ disabled: rangesFull || lunchAdded }}
            style={({ pressed }) => [
              styles.addRangeButton,
              (rangesFull || lunchAdded) && styles.disabledButton,
              pressed && styles.pressed,
            ]}
          >
            <Coffee color={colors.primaryPressed} size={17} strokeWidth={2.4} />
            <Text style={styles.addRangeText}>{lunchAdded ? '已加午休' : '加午休'}</Text>
          </Pressable>

          <Pressable
            onPress={() => addQuietRange('custom')}
            accessibilityRole="button"
            disabled={rangesFull}
            accessibilityState={{ disabled: rangesFull }}
            style={({ pressed }) => [
              styles.addRangeButton,
              rangesFull && styles.disabledButton,
              pressed && styles.pressed,
            ]}
          >
            <Plus color={colors.primaryPressed} size={17} strokeWidth={2.4} />
            <Text style={styles.addRangeText}>加一段</Text>
          </Pressable>
        </View>
      </AppCard>
    </Screen>
  );
}
