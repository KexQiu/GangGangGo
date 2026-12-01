import { createStyles } from '../styles/toiletStyles';
import { useRouter } from 'expo-router';
import { SquatIcon } from '../../../components/icons/SquatIcon';
import { Text, View } from 'react-native';

import { AppButton } from '../../../components/AppButton';
import { AppCard } from '../../../components/AppCard';
import { AppTopBar } from '../../../components/AppTopBar';
import { PageHeader } from '../../../components/PageHeader';
import { Screen } from '../../../components/Screen';
import { routes } from '../../../navigation/routes';
import { useAppTheme } from '../../../theme/themeProvider';
import { useToiletTimerScreen } from '../hooks/useToiletTimerScreen';
import { formatToiletDuration } from '../toiletLogic';
import { PendingToiletRecords } from '../components/PendingToiletRecords';

export default function ToiletScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const timer = useToiletTimerScreen({
    onComplete: ({ draftId }) => {
      router.push({
        pathname: routes.toiletComplete,
        params: { draftId },
      });
    },
    onDiscard: () => router.dismissTo(routes.home),
  });
  const styles = createStyles(colors, timer.stage);

  if (timer.otherTimer) {
    return (
      <Screen>
        <AppTopBar fallbackHref={routes.home} title="蹲会儿" />
        <PageHeader
          title="还有一次计时没结束"
          subtitle="这次计时是在另一份资料下开始的。切回当时的账号可以接着记，也可以放弃这次计时。"
        />
        <AppButton onPress={() => router.navigate(routes.me)}>去我的账号</AppButton>
        <AppButton variant="secondary" onPress={timer.confirmDiscardTimer}>
          放弃这次计时
        </AppButton>
      </Screen>
    );
  }

  if (!timer.hasStarted) {
    return (
      <Screen>
        <AppTopBar fallbackHref={routes.home} title="蹲会儿" />
        <PageHeader title="蹲会儿" />
        <PendingToiletRecords />
        <AppCard muted style={styles.startCard}>
          <View style={styles.startIcon}>
            <SquatIcon color={colors.info} size={40} />
          </View>
          <Text style={styles.startTitle}>准备好了就开始</Text>
          <Text style={styles.startText}>
            有便意时再坐下，排完就起身。暂时排不出来时可以稍后再试。5、10、15、20 分钟是计时提醒，无需等到提醒才离开。
          </Text>
        </AppCard>
        <AppButton disabled={timer.authLoading || timer.isFinishing} onPress={timer.startTimer}>
          {timer.isFinishing ? '正在保存草稿…' : '开始计时'}
        </AppButton>
      </Screen>
    );
  }

  return (
    <Screen
      bottomSafeArea
      contentStyle={styles.screenContent}
      footer={
        <View style={styles.actions}>
          <AppButton disabled={timer.isFinishing} onPress={() => void timer.endTimer()} style={styles.actionButton}>
            {timer.isFinishing ? '保存草稿中…' : '收工'}
          </AppButton>
          <AppButton
            disabled={timer.isFinishing}
            onPress={timer.togglePause}
            style={styles.actionButton}
            variant="secondary"
          >
            {timer.isPaused ? '继续' : '暂停'}
          </AppButton>
        </View>
      }
    >
      <AppTopBar fallbackHref={routes.home} onBackPress={timer.confirmDiscardTimer} title="蹲会儿" variant="close" />
      <AppCard style={styles.timerCard}>
        <View style={styles.timerRing}>
          <Text adjustsFontSizeToFit numberOfLines={1} style={styles.timerText}>
            {formatToiletDuration(timer.elapsedSeconds)}
          </Text>
        </View>
        <Text accessibilityLiveRegion="polite" style={styles.stageTitle}>
          {timer.isPaused ? '计时已暂停' : timer.stageCopy.title}
        </Text>
        <Text style={styles.stageDescription}>
          {timer.isPaused && timer.stage === 'normal'
            ? '暂停的时间不会算进去。办完了也可以直接收工。'
            : timer.stageCopy.description}
        </Text>
      </AppCard>
      {timer.stage === 'normal' && !timer.isPaused && (
        <Text style={styles.stageDescription}>第一次提醒在 5 分钟。排完或没了便意，随时可以收工。</Text>
      )}
    </Screen>
  );
}
