import { Text } from 'react-native';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { useAppTheme } from '../../theme/themeProvider';
import { useHabitStore } from './habitStore';
import { useAuthStore } from '../account/authStore';

export function HabitLoadingCard() {
  const { colors } = useAppTheme();
  const error = useHabitStore((state) => state.error);
  const ready = useAuthStore((state) => state.hasHydrated && !state.isLoading);
  const failed = ready && Boolean(error);
  return (
    <AppCard style={{ gap: 12 }}>
      <Text accessibilityLiveRegion="polite" style={{ color: failed ? colors.danger : colors.textMuted }}>
        {failed ? '这次没能打开小账本。' : '正在打开小账本…'}
      </Text>
      {failed ? (
        <AppButton variant="secondary" onPress={() => void useHabitStore.getState().hydrate()}>
          再读一次
        </AppButton>
      ) : null}
    </AppCard>
  );
}
