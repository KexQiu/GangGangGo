import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { AppButton } from '../../src/components/AppButton';
import { AppCard } from '../../src/components/AppCard';
import { AppTopBar } from '../../src/components/AppTopBar';
import { Screen } from '../../src/components/Screen';
import { useTrainingPreferencesStore } from '../../src/features/training/trainingPreferencesStore';
import { trainingEligibilityGuidance, trainingSafetyGuidance } from '../../src/features/safety/healthGuidance';
import { useAppTheme } from '../../src/theme/themeProvider';
import { isTrainingPresetId } from '../../src/features/training/presets';
import { authSessionContext } from '../../src/api/sessionContext';
import { routes } from '../../src/navigation/routes';
export default function TrainingGuideScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const { presetId } = useLocalSearchParams<{ presetId?: string }>();
  const { colors } = useAppTheme();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const confirming = useRef(false);
  async function confirm() {
    if (confirming.current) return;
    const generation = authSessionContext.getGeneration();
    confirming.current = true;
    setError(null);
    setSaving(true);
    try {
      await useTrainingPreferencesStore.getState().update({ onboardingSeen: true });
      if (!navigation.isFocused() || !authSessionContext.isGenerationCurrent(generation)) return;
      if (isTrainingPresetId(presetId)) router.replace({ pathname: routes.trainingSession, params: { presetId } });
      else router.dismissTo(routes.training);
    } catch (error) {
      setError(error instanceof Error ? error.message : '保存失败，请重试');
    } finally {
      confirming.current = false;
      setSaving(false);
    }
  }
  return (
    <Screen>
      <AppTopBar fallbackHref="/training" title="先了解动作" />
      <View style={{ gap: 16 }}>
        {[
          trainingEligibilityGuidance,
          '找个舒服的姿势，想象要忍住排气，感觉肛门周围轻轻向内、向上提起。排尿时不要做这项练习。',
          trainingSafetyGuidance,
          '来电、锁屏或节奏提示中断时，请先放松。每次都等肌肉完全松开再收缩。如果提示太快，可以暂停，或在训练设置里延长放松时间。找不到用力的位置或反复难以放松时，请先咨询盆底康复专业人员。',
        ].map((text) => (
          <AppCard key={text}>
            <Text style={{ color: colors.text, lineHeight: 24 }}>{text}</Text>
          </AppCard>
        ))}
        <Text style={{ color: colors.textMuted }}>这份说明教你怎么做，无法判断你适不适合练。</Text>
        <AppButton disabled={saving} onPress={() => void confirm()}>
          {isTrainingPresetId(presetId) ? '已了解，开始准备' : '已了解，选择节奏'}
        </AppButton>
        {error && (
          <Text accessibilityRole="alert" style={{ color: colors.warning }}>
            {error}
          </Text>
        )}
      </View>
    </Screen>
  );
}
