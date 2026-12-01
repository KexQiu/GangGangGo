import { Text, View } from 'react-native';
import { Bell, ChevronRight } from 'lucide-react-native';

import { AppButton } from '../../../components/AppButton';
import { AppCard } from '../../../components/AppCard';
import { PressableScale } from '../../../components/feedback/PressableScale';
import { SquatIcon } from '../../../components/icons/SquatIcon';
import { FlowerLiftIcon } from '../../training/FlowerLiftIcon';
import { useAppTheme } from '../../../theme/themeProvider';
import { createStyles } from '../styles/todayStyles';

type ReminderSetupPromptProps = {
  onPress: () => void;
};

export function ReminderSetupPrompt({ onPress }: ReminderSetupPromptProps) {
  const { colors } = useAppTheme();
  const styles = createStyles(colors);

  return (
    <PressableScale accessibilityLabel="小暗号还没安排，去设置隐私提醒" onPress={onPress} style={styles.reminderPrompt}>
      <View style={styles.reminderPromptIcon}>
        <Bell color={colors.privacy} size={21} strokeWidth={2.4} />
      </View>
      <View style={styles.rowCopy}>
        <Text style={styles.reminderPromptTitle}>小暗号还没安排</Text>
        <Text style={styles.reminderPromptText}>给练习或起身走动设个提醒。</Text>
      </View>
      <ChevronRight color={colors.privacy} size={19} strokeWidth={2.4} />
    </PressableScale>
  );
}

type ToiletPriorityCardProps = {
  disabled: boolean;
  status: 'idle' | 'running' | 'paused' | 'other';
  onPress: () => void;
  onAddObservation: () => void;
};

const timerCopy = {
  idle: { button: '开始计时', hint: '办完就点「收工」，不用等提醒。' },
  running: { button: '回到计时', hint: '这次还在计时，办完就可以收工。' },
  paused: { button: '查看已暂停的计时', hint: '计时停在刚才，可以接着计，也可以收工。' },
  other: { button: '查看计时', hint: '这台设备上还有一次未结束的计时。' },
};

export function ToiletPriorityCard({ disabled, status, onPress, onAddObservation }: ToiletPriorityCardProps) {
  const { colors } = useAppTheme();
  const styles = createStyles(colors);
  const { button, hint } = timerCopy[status];

  return (
    <AppCard style={styles.toiletPriorityCard}>
      <View style={styles.heroTop}>
        <View style={styles.heroCopy}>
          <Text style={styles.heroTitle}>蹲会儿</Text>
          <Text style={styles.mutedText}>{hint}</Text>
        </View>
        <View style={styles.toiletRing}>
          <View style={styles.toiletRingInner}>
            <SquatIcon color={colors.primaryPressed} size={32} />
          </View>
        </View>
      </View>
      <AppButton accessibilityLabel={`蹲会儿，${button}`} disabled={disabled} onPress={onPress}>
        {button}
      </AppButton>
      <AppButton disabled={disabled} onPress={onAddObservation} variant="secondary">
        补记排便观察
      </AppButton>
    </AppCard>
  );
}

type TrainingQuickStartCardProps = {
  recordCount: number;
  completedCount: number;
  onPress: () => void;
  target: number | null;
};

export function TrainingQuickStartCard({ completedCount, recordCount, onPress, target }: TrainingQuickStartCardProps) {
  const { colors } = useAppTheme();
  const styles = createStyles(colors);
  const isComplete = target !== null && completedCount >= target;
  const progressLabel = target === null ? `今日记录 ${recordCount} 条` : `${completedCount}/${target}`;

  return (
    <PressableScale
      accessibilityHint="查看训练节奏并开始菊花抬。"
      accessibilityLabel={`菊花抬，${progressLabel}`}
      onPress={onPress}
      style={styles.trainingQuickCard}
    >
      <View style={styles.trainingIcon}>
        <FlowerLiftIcon color={colors.primaryPressed} size={32} />
      </View>
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle}>
          菊花抬 <Text style={styles.trainingProgress}>{progressLabel}</Text>
        </Text>
        <Text style={styles.trainingDescription}>
          {isComplete ? '今天的目标已经记满了，可以歇会儿。' : '先看看动作说明，再选适合自己的节奏。'}
        </Text>
      </View>
      <ChevronRight color={colors.textSubtle} size={19} strokeWidth={2.4} />
    </PressableScale>
  );
}
