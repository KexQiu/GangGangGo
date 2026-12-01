import { useRouter } from 'expo-router';
import { Bell, Monitor, Moon, ShieldCheck, Smartphone, Sun, Volume2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Switch, Text, View } from 'react-native';

import { AppButton } from '../../src/components/AppButton';
import { AppCard } from '../../src/components/AppCard';
import { AppTopBar } from '../../src/components/AppTopBar';
import { OptionRow } from '../../src/components/OptionRow';
import { PageHeader } from '../../src/components/PageHeader';
import { Screen } from '../../src/components/Screen';
import { useAppSettingsStore } from '../../src/features/settings/appSettingsStore';
import { isToiletLiveActivitySupported } from '../../src/features/toilet/toiletLiveActivity';
import { useForegroundFocus } from '../../src/navigation/useForegroundFocus';
import { routes } from '../../src/navigation/routes';
import { useAppTheme } from '../../src/theme/themeProvider';
import { type ThemeMode } from '../../src/theme/themeStore';

const themeOptions: Array<{
  description: string;
  icon: typeof Monitor;
  mode: ThemeMode;
  title: string;
}> = [
  {
    description: '手机切换浅色或深色时，小提督也跟着换',
    icon: Monitor,
    mode: 'system',
    title: '跟随系统',
  },
  {
    description: '一直使用浅色外观',
    icon: Sun,
    mode: 'light',
    title: '浅色模式',
  },
  {
    description: '一直使用深色外观',
    icon: Moon,
    mode: 'dark',
    title: '深色模式',
  },
];

export default function SettingsScreen() {
  const router = useRouter();
  const theme = useAppTheme();
  const toiletLiveActivityEnabled = useAppSettingsStore((state) => state.toiletLiveActivityEnabled);
  const toiletStageNotificationEnabled = useAppSettingsStore((state) => state.toiletStageNotificationEnabled);
  const toiletStageSoundEnabled = useAppSettingsStore((state) => state.toiletStageSoundEnabled);
  const setToiletLiveActivityEnabled = useAppSettingsStore((state) => state.setToiletLiveActivityEnabled);
  const setToiletStageNotificationEnabled = useAppSettingsStore((state) => state.setToiletStageNotificationEnabled);
  const setToiletStageSoundEnabled = useAppSettingsStore((state) => state.setToiletStageSoundEnabled);
  const styles = createStyles(theme.colors);
  const { isFocused, isAppActive } = useForegroundFocus();
  const [activityAvailable, setActivityAvailable] = useState<boolean | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'ios' || !isFocused || !isAppActive) return;
    let current = true;
    void isToiletLiveActivitySupported().then((available) => {
      if (current) setActivityAvailable(available);
    });
    return () => {
      current = false;
    };
  }, [isFocused, isAppActive]);

  return (
    <Screen>
      <AppTopBar fallbackHref={routes.me} title="设置" />

      <PageHeader title="设置" />

      <Text style={styles.groupTitle}>外观模式</Text>
      <View style={styles.optionGroup}>
        {themeOptions.map((option) => (
          <OptionRow
            description={option.description}
            icon={option.icon}
            key={option.mode}
            onPress={() => theme.setThemeMode(option.mode)}
            selected={theme.themeMode === option.mode}
            title={option.title}
          />
        ))}
      </View>

      <Text style={styles.groupTitle}>应用设置</Text>
      <AppCard style={styles.settingsCard}>
        <View style={styles.settingLine}>
          <Bell color={theme.colors.privacy} size={20} strokeWidth={2.3} />
          <View style={styles.settingText}>
            <Text style={styles.settingTitle}>小暗号设置</Text>
            <Text style={styles.settingDescription}>可以选什么时候提醒、什么时候不打扰。</Text>
          </View>
        </View>
        <AppButton onPress={() => router.push(routes.reminders)} style={styles.inlineButton} variant="secondary">
          管理暗号
        </AppButton>

        <View style={styles.divider} />

        <View style={styles.settingLine}>
          <ShieldCheck color={theme.colors.info} size={20} strokeWidth={2.3} />
          <View style={styles.settingText}>
            <Text style={styles.settingTitle}>安全说明</Text>
            <Text style={styles.settingDescription}>哪些情况可以练，什么时候该停下或去看医生。</Text>
          </View>
        </View>
        <AppButton onPress={() => router.push(routes.safety)} style={styles.inlineButton} variant="secondary">
          查看安全说明
        </AppButton>

        {Platform.OS === 'ios' ? (
          <>
            <View style={styles.divider} />

            <View style={styles.settingLine}>
              <Smartphone color={theme.colors.privacy} size={20} strokeWidth={2.3} />
              <View style={styles.settingText}>
                <Text style={styles.settingTitle}>灵动岛计时</Text>
                <Text style={styles.settingDescription}>
                  {activityAvailable === false
                    ? '这台 iPhone 目前无法显示实时活动。你仍然可以在 App 里计时。'
                    : '打开后，旁人也可能在锁屏上看到计时。关掉就会收起，App 里照常计时。'}
                </Text>
              </View>
              <Switch
                accessibilityLabel="灵动岛计时"
                disabled={activityAvailable !== true && !toiletLiveActivityEnabled}
                ios_backgroundColor={theme.colors.border}
                onValueChange={setToiletLiveActivityEnabled}
                thumbColor={toiletLiveActivityEnabled ? theme.colors.primary : theme.colors.surface}
                trackColor={{
                  false: theme.colors.border,
                  true: theme.colors.primarySoft,
                }}
                value={toiletLiveActivityEnabled}
              />
            </View>
          </>
        ) : null}

        <View style={styles.divider} />

        <View style={styles.settingLine}>
          <Volume2 color={theme.colors.info} size={20} strokeWidth={2.3} />
          <View style={styles.settingText}>
            <Text style={styles.settingTitle}>声音与震动</Text>
            <Text style={styles.settingDescription}>蹲会儿到点会提醒你。系统通知默认是静音的。</Text>
          </View>
        </View>

        <View style={styles.switchLine}>
          <View style={styles.settingText}>
            <Text style={styles.switchTitle}>蹲会儿离开提醒</Text>
            <Text style={styles.settingDescription}>离开 App 后，计时到 5、10、15、20 分钟会发通知。</Text>
          </View>
          <Switch
            accessibilityLabel="蹲会儿离开提醒"
            ios_backgroundColor={theme.colors.border}
            onValueChange={setToiletStageNotificationEnabled}
            thumbColor={toiletStageNotificationEnabled ? theme.colors.primary : theme.colors.surface}
            trackColor={{
              false: theme.colors.border,
              true: theme.colors.primarySoft,
            }}
            value={toiletStageNotificationEnabled}
          />
        </View>

        <View style={styles.switchLine}>
          <View style={styles.settingText}>
            <Text style={styles.switchTitle}>阶段音效</Text>
            <Text style={styles.settingDescription}>在 App 内切换阶段时播放短音效，5 分钟轻敲门，后面逐步认真。</Text>
          </View>
          <Switch
            accessibilityLabel="阶段音效"
            ios_backgroundColor={theme.colors.border}
            onValueChange={setToiletStageSoundEnabled}
            thumbColor={toiletStageSoundEnabled ? theme.colors.primary : theme.colors.surface}
            trackColor={{
              false: theme.colors.border,
              true: theme.colors.primarySoft,
            }}
            value={toiletStageSoundEnabled}
          />
        </View>
      </AppCard>
    </Screen>
  );
}

type ThemeColors = ReturnType<typeof useAppTheme>['colors'];

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    groupTitle: {
      color: colors.text,
      fontSize: 16,
      fontWeight: '800',
      marginBottom: 12,
      marginTop: 2,
    },
    optionGroup: {
      marginBottom: 24,
    },
    settingsCard: {
      paddingVertical: 18,
    },
    settingLine: {
      alignItems: 'flex-start',
      flexDirection: 'row',
      gap: 12,
    },
    settingText: {
      flex: 1,
    },
    settingTitle: {
      color: colors.text,
      fontSize: 15,
      fontWeight: '800',
      marginBottom: 5,
    },
    settingDescription: {
      color: colors.textMuted,
      fontSize: 13,
      fontWeight: '500',
      lineHeight: 19,
    },
    switchLine: {
      alignItems: 'center',
      backgroundColor: colors.surfaceMuted,
      borderRadius: 16,
      flexDirection: 'row',
      gap: 12,
      marginTop: 14,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    switchTitle: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '800',
      marginBottom: 4,
    },
    inlineButton: {
      marginTop: 14,
      minHeight: 46,
    },
    divider: {
      backgroundColor: colors.border,
      height: 1,
      marginVertical: 18,
    },
  });
}
