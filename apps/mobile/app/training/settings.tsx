import { trainingDefaults, type TrainingPresetId } from '@xiaotidu/contracts';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppButton } from '../../src/components/AppButton';
import { AppCard } from '../../src/components/AppCard';
import { AppTopBar } from '../../src/components/AppTopBar';
import { Screen } from '../../src/components/Screen';
import { trainingPresets } from '../../src/features/training/presets';
import { useTrainingPreferencesStore } from '../../src/features/training/trainingPreferencesStore';
import { useAppTheme } from '../../src/theme/themeProvider';

export default function TrainingSettingsScreen() {
  const { colors } = useAppTheme();
  const { preferences, hasHydrated, hydrate, update, error } = useTrainingPreferencesStore();
  const [saveError, setSaveError] = useState<string | null>(null);
  useEffect(() => {
    void hydrate();
  }, [hydrate]);
  async function save(patch: Parameters<typeof update>[0]) {
    setSaveError(null);
    try {
      await update(patch);
    } catch {
      setSaveError('刚才的改动没能保存，可以再选一次。');
    }
  }
  function adjust(
    id: TrainingPresetId,
    key: 'contractSeconds' | 'relaxSeconds' | 'repetitions',
    delta: number,
    min: number,
    max: number,
  ) {
    void save(({ presets }) => {
      const plan = presets[id];
      const value = Math.max(min, Math.min(max, plan[key] + delta));
      return value === plan[key] ? null : { presets: { ...presets, [id]: { ...plan, [key]: value } } };
    });
  }
  if (!hasHydrated)
    return (
      <Screen>
        <AppTopBar fallbackHref="/training" title="训练设置" />
        <AppCard style={styles.card}>
          <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>
            {error ? '没能读到你的训练设置。' : '正在读取训练设置…'}
          </Text>
          {error && (
            <AppButton variant="secondary" onPress={() => void hydrate()}>
              重新读取设置
            </AppButton>
          )}
        </AppCard>
      </Screen>
    );
  return (
    <Screen>
      <AppTopBar fallbackHref="/training" title="训练设置" />
      <Text style={{ color: colors.textMuted, marginBottom: 16 }}>
        这里可以调动作时长和次数。能选的数字只是应用的设置范围，适合练多少要看自己的情况和专业建议。调整会从下次新练习开始生效。
      </Text>
      <AppCard style={styles.card}>
        <Text style={[styles.title, { color: colors.text }]}>每日记录目标</Text>
        <Text style={{ color: colors.textMuted }}>想记个数，可以给自己定个目标。这里的选择和每日提醒分开保存。</Text>
        <View style={styles.row}>
          {([null, 1, 2] as const).map((target) => (
            <AppButton
              key={String(target)}
              selected={preferences.dailyTarget === target}
              variant={preferences.dailyTarget === target ? 'primary' : 'secondary'}
              onPress={() => void save({ dailyTarget: target })}
            >
              {target === null ? '不设目标' : `${target} 组`}
            </AppButton>
          ))}
        </View>
      </AppCard>
      {trainingPresets.map((preset) => {
        const plan = preferences.presets[preset.id];
        const base = trainingDefaults[preset.id];
        const adjusted =
          plan.contractSeconds !== base.contractSeconds ||
          plan.relaxSeconds !== base.relaxSeconds ||
          plan.repetitions !== base.repetitions;
        return (
          <AppCard key={preset.id} style={styles.card}>
            <Text style={[styles.title, { color: colors.text }]}>
              {preset.name}
              {adjusted ? ' · 已调整' : ''}
            </Text>
            {(
              [
                ['contractSeconds', '收缩秒数', 1, base.contractSeconds],
                ['relaxSeconds', '放松秒数', base.relaxSeconds, 30],
                ['repetitions', '重复次数', 1, base.repetitions],
              ] as const
            ).map(([key, label, min, max]) => (
              <View key={key} style={styles.row}>
                <Text
                  accessibilityLabel={`${preset.name}${label}，${plan[key]}`}
                  style={{ color: colors.text, flex: 1 }}
                >
                  {label}：{plan[key]}
                </Text>
                <AppButton
                  accessibilityLabel={`减少${preset.name}${label}`}
                  disabled={plan[key] <= min}
                  variant="secondary"
                  onPress={() => adjust(preset.id, key, -1, min, max)}
                >
                  −
                </AppButton>
                <AppButton
                  accessibilityLabel={`增加${preset.name}${label}`}
                  disabled={plan[key] >= max}
                  variant="secondary"
                  onPress={() => adjust(preset.id, key, 1, min, max)}
                >
                  ＋
                </AppButton>
              </View>
            ))}
            <AppButton
              disabled={!adjusted}
              variant="secondary"
              onPress={() => void save(({ presets }) => ({ presets: { ...presets, [preset.id]: { ...base } } }))}
            >
              恢复此预设
            </AppButton>
          </AppCard>
        );
      })}
      {saveError && (
        <Text accessibilityRole="alert" style={{ color: colors.warning }}>
          {saveError}
        </Text>
      )}
    </Screen>
  );
}
const styles = StyleSheet.create({
  card: { marginBottom: 16, gap: 12 },
  title: { fontSize: 18, fontWeight: '700' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
});
