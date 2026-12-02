import { trainingDiscomfortGuidance, trainingSafetyGuidance } from '../../src/features/safety/healthGuidance';
import { useLocalSearchParams, useRouter, useNavigation } from 'expo-router';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { authSessionContext } from '../../src/api/sessionContext';
import { useTrainingClock } from '../../src/features/training/useTrainingClock';
import { snapshotTrainingSelection } from '../../src/features/training/trainingClock';
import { createTrainingCompletion } from '../../src/features/training/trainingCompletion';
import type {
  TrainingEndReason,
  TrainingFeedback,
  TrainingPreset,
  TrainingSelection,
} from '../../src/features/training/trainingTypes';
import { AppButton } from '../../src/components/AppButton';
import { AppCard } from '../../src/components/AppCard';
import { AppTopBar } from '../../src/components/AppTopBar';
import { Screen } from '../../src/components/Screen';
import { formatTrainingDuration } from '../../src/features/training/trainingLogic';
import { useTrainingStore } from '../../src/features/training/trainingStore';
import { routes } from '../../src/navigation/routes';
import { useLocalDay } from '../../src/navigation/useLocalDay';
import { useAppTheme } from '../../src/theme/themeProvider';

type NextTraining = { previousId: string; selection: TrainingSelection; generation: number };

export default function TrainingSessionScreen() {
  const { presetId } = useLocalSearchParams<{ presetId?: string }>();
  const [next, setNext] = useState<NextTraining>();
  return (
    <TrainingSessionContent
      key={next?.previousId ?? 'entry'}
      requestedId={next?.selection?.presetId ?? presetId}
      requestedPlan={next?.selection?.plan}
      selectedGeneration={next?.generation}
      onStartNext={setNext}
    />
  );
}

function TrainingSessionContent({
  requestedId,
  requestedPlan,
  selectedGeneration,
  onStartNext,
}: {
  requestedId: string | undefined;
  requestedPlan?: TrainingSelection['plan'];
  selectedGeneration?: number;
  onStartNext: (next: NextTraining) => void;
}) {
  const router = useRouter();
  const navigation = useNavigation();
  const training = useTrainingClock(requestedId, requestedPlan, selectedGeneration);
  useLocalDay();
  const { isPaused, confirmPrompt } = training;
  const clock = training.clock;
  const { colors } = useAppTheme();
  const styles = createStyles(colors);
  const [saving, setSaving] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [reviewedRecovery, setReviewedRecovery] = useState(false);
  const navigating = useRef(false);
  const pendingNavigation = useRef<(() => void) | null>(null);
  const completion = useRef<ReturnType<typeof createTrainingCompletion> | null>(null);
  completion.current ??= createTrainingCompletion(
    async ({ session, generation }) => {
      await useTrainingStore.getState().addSession(session, { generation });
      authSessionContext.assertGeneration(generation);
      training.clear();
    },
    ({ session, generation, next }) => {
      navigating.current = true;
      if (pendingNavigation.current) pendingNavigation.current();
      else if (next) {
        // The next clock is created by its focus effect, so a covered screen stays idle until return.
        if (authSessionContext.isGenerationCurrent(generation))
          onStartNext({ previousId: session.id, selection: next, generation });
      } else router.replace({ pathname: routes.trainingComplete, params: { id: session.id } });
    },
    (error) => setSaveError(error instanceof Error ? error.message : '保存失败，请重试。'),
  );

  async function save(feedback?: TrainingFeedback, next?: TrainingSelection) {
    if (!clock || (!clock.draft && !next) || saving) return;
    setSaving(true);
    setSaveError(null);
    setAttempted(true);
    await completion.current!.finish(() => {
      if (training.generation === undefined) throw new Error('账号资料未就绪。');
      const ended = clock.draft ?? clock.finish(clock.stale ? 'interrupted' : 'user_stopped');
      const session = feedback === undefined ? ended : clock.setFeedback(feedback);
      clock.lockSubmission();
      return { session, generation: training.generation, next };
    });
    setSaving(false);
  }
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(
    () =>
      navigation.addListener('beforeRemove', (event) => {
        if (
          navigating.current ||
          !training.clock?.draft ||
          training.generation === undefined ||
          !authSessionContext.isGenerationCurrent(training.generation)
        )
          return;
        event.preventDefault();
        pendingNavigation.current = () => navigation.dispatch(event.data.action);
        void saveRef.current();
      }),
    [navigation, training.clock, training.generation],
  );

  const phase = clock?.phase;
  const stoppedForDiscomfort = clock?.draft?.endReason === 'discomfort';
  const completed = clock?.completedRepetitions ?? 0;
  const promptRevision = clock?.promptRevision;
  useLayoutEffect(() => {
    if (isPaused || phase === 'ended' || phase === undefined) return;
    confirmPrompt();
  }, [phase, promptRevision, isPaused, confirmPrompt]);

  function finish(reason: TrainingEndReason) {
    try {
      if (!clock) return false;
      clock.finish(reason);
      training.setPaused(true);
      training.publish();
      return true;
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : '结束失败，请重试。');
      return false;
    }
  }
  function close() {
    if (saving) return;
    if (!clock || (training.generation !== undefined && !authSessionContext.isGenerationCurrent(training.generation))) {
      navigating.current = true;
      router.dismissTo(routes.training);
      return;
    }
    if (clock?.draft) {
      void save();
      return;
    }
    const wasPaused = training.isPaused;
    training.setPaused(true);
    Alert.alert('结束这次练习？', '请先停止收缩，充分放松。可以保留已完成的记录。', [
      {
        text: '继续练习',
        style: 'cancel',
        onPress: () => {
          if (!wasPaused) training.setPaused(false);
        },
      },
      { text: '结束并记录', onPress: () => finish('user_stopped') },
      {
        text: '放弃记录',
        style: 'destructive',
        onPress: () => {
          try {
            training.clear();
            navigating.current = true;
            router.dismissTo(routes.training);
          } catch (error) {
            setSaveError(error instanceof Error ? error.message : '放弃失败，请重试。');
          }
        },
      },
    ]);
  }
  const title = clock?.draft
    ? '本次已结束，请放松'
    : training.isPaused
      ? '已暂停，请充分放松'
      : phase === 'prepare'
        ? '准备，正常呼吸'
        : phase === 'contract'
          ? '轻轻向上收缩'
          : '充分放松';
  if (clock?.recovered && !clock.draft && !reviewedRecovery && training.selectedPreset) {
    const selected = training.selectedPreset;
    const describe = (preset: TrainingPreset) =>
      `${preset.name} · 收缩 ${preset.contractSeconds} 秒 · 放松 ${preset.relaxSeconds} 秒 · ${preset.repetitions} 次`;
    return (
      <Screen bottomSafeArea>
        <AppTopBar fallbackHref={routes.training} onBackPress={close} title="上次练习尚未结束" />
        <AppCard style={styles.recoveryCard}>
          <Text style={styles.tipsTitle}>上次练习已暂停</Text>
          <Text style={styles.tipsText}>{describe(clock.preset)}</Text>
          <Text style={styles.tipsText}>
            上次已完成 {completed} 次。{clock.stale ? '这是之前日期的练习，只能结束归档。' : '继续时会先充分放松。'}
          </Text>
          {!clock.stale && (
            <AppButton
              disabled={!training.ready}
              onPress={() => {
                setReviewedRecovery(true);
                training.setPaused(false);
              }}
            >
              继续上次练习
            </AppButton>
          )}
          <AppButton
            disabled={!training.ready}
            variant="secondary"
            onPress={() => finish(clock.stale ? 'interrupted' : 'user_stopped')}
          >
            只结束上次，填写反馈
          </AppButton>
        </AppCard>
        <AppCard style={styles.recoveryCard}>
          <Text style={styles.tipsTitle}>这次选择的节奏</Text>
          <Text style={styles.tipsText}>{describe(selected)}</Text>
          <AppButton
            disabled={!training.ready || saving}
            onPress={() => {
              try {
                const selection = snapshotTrainingSelection(selected);
                void save(undefined, selection);
              } catch (error) {
                setSaveError(error instanceof Error ? error.message : '无法读取所选节奏。');
              }
            }}
          >
            保存上次进度，按所选节奏新开
          </AppButton>
        </AppCard>
        {(saveError || training.error) && (
          <Text accessibilityRole="alert" style={styles.safetyHint}>
            {saveError ?? training.error}
          </Text>
        )}
      </Screen>
    );
  }
  return (
    <Screen
      bottomSafeArea
      contentStyle={styles.content}
      footer={
        clock &&
        !clock.draft && (
          <View style={styles.controls}>
            <View style={styles.controlRow}>
              <AppButton
                disabled={!training.ready || clock?.stale}
                onPress={() => training.setPaused(!training.isPaused)}
                style={styles.control}
                variant="secondary"
              >
                {training.isPaused ? '继续' : '暂停'}
              </AppButton>
              <AppButton
                disabled={!training.ready}
                onPress={() => finish(clock?.stale ? 'interrupted' : 'user_stopped')}
                style={styles.control}
              >
                结束并记录
              </AppButton>
            </View>
            <AppButton disabled={!training.ready} onPress={() => finish('discomfort')} variant="warning">
              因不适停止
            </AppButton>
          </View>
        )
      }
    >
      <AppTopBar fallbackHref={routes.training} onBackPress={close} title="菊花抬" variant="close" />
      <AppCard muted style={styles.timerCard}>
        <Text style={styles.title}>{clock?.preset.name ?? '准备中'}</Text>
        <Text style={styles.phaseTitle}>{clock ? title : '正在读取进度…'}</Text>
        {clock && !clock.draft && (
          <Text style={styles.countdown}>{training.isPaused ? '—' : clock?.remainingSeconds || '—'}</Text>
        )}
        <Text style={styles.progressText}>
          已完成 {completed}/{clock?.preset.repetitions ?? '—'} 次 · 有效用时{' '}
          {formatTrainingDuration(training.elapsedSeconds)}
        </Text>
        {clock && (
          <Text style={styles.tipsText}>
            收缩 {clock.preset.contractSeconds} 秒 · 放松 {clock.preset.relaxSeconds} 秒
          </Text>
        )}
        <Text style={styles.safetyHint}>
          {training.isPaused || clock?.draft ? '停止收缩，充分放松，正常呼吸。' : trainingSafetyGuidance}
        </Text>
        {clock?.interrupted && (
          <Text accessibilityRole="alert" style={styles.safetyHint}>
            刚才停了一下，先放松。还没提示完的动作不会补记。
          </Text>
        )}
        {clock?.stale && !clock.draft && (
          <Text style={styles.safetyHint}>这是之前日期的进度，请保存为未完成记录或放弃，不能继续训练。</Text>
        )}
        {!clock?.draft && (
          <Text style={styles.tipsText}>来电、锁屏或提示中断时先放松。练习会暂停，继续时先完整放松。</Text>
        )}
      </AppCard>
      {clock?.draft ? (
        <AppCard style={styles.tipsCard}>
          <Text style={styles.tipsTitle}>{stoppedForDiscomfort ? '已因不适停止练习' : '本次练习有没有不适？'}</Text>
          {stoppedForDiscomfort || clock.draft.feedback === 'reported' ? (
            <Text style={styles.safetyHint}>{trainingDiscomfortGuidance}</Text>
          ) : (
            <Text style={styles.tipsText}>可以跳过反馈。你的选择不会改动计时和次数。</Text>
          )}
          {!attempted && !clock.submissionLocked ? (
            <View style={{ gap: 10 }}>
              {!stoppedForDiscomfort && (
                <>
                  <AppButton onPress={() => void save('none')} variant="secondary">
                    无不适，保存
                  </AppButton>
                  <AppButton onPress={() => void save('reported')} variant="warning">
                    有不适，保存
                  </AppButton>
                </>
              )}
              <AppButton onPress={() => void save()} variant="secondary">
                {clock.draft.feedback === 'reported' ? '保留不适反馈并保存' : '跳过并保存'}
              </AppButton>
            </View>
          ) : (
            <AppButton disabled={saving} onPress={() => void save()}>
              {saving ? '保存中…' : '重试保存'}
            </AppButton>
          )}
        </AppCard>
      ) : null}
      {(saveError || training.error) && (
        <Text accessibilityRole="alert" style={styles.safetyHint}>
          {saveError ?? training.error}
        </Text>
      )}
      {training.error && !clock && training.retryRead && (
        <AppButton onPress={training.retryRead} variant="secondary">
          重新读取训练进度
        </AppButton>
      )}
    </Screen>
  );
}

type ThemeColors = ReturnType<typeof useAppTheme>['colors'];

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    content: { gap: 14, paddingBottom: 16 },
    controls: { gap: 8 },
    controlRow: { flexDirection: 'row', gap: 8 },
    control: { flex: 1 },
    title: {
      color: colors.text,
      fontSize: 24,
      fontWeight: '800',
    },
    timerCard: {
      alignItems: 'center',
      borderRadius: 32,
      paddingVertical: 34,
    },
    countdown: {
      color: colors.text,
      fontSize: 76,
      fontVariant: ['tabular-nums'],
      fontWeight: '800',
      letterSpacing: 0,
    },
    phaseTitle: {
      color: colors.text,
      fontSize: 22,
      fontWeight: '800',
      marginBottom: 8,
    },
    safetyHint: {
      color: colors.textMuted,
      fontSize: 14,
      fontWeight: '600',
      lineHeight: 20,
      marginBottom: 26,
      textAlign: 'center',
    },
    progressText: {
      color: colors.textMuted,
      fontSize: 12,
      fontWeight: '700',
      marginTop: 12,
    },
    tipsCard: {
      padding: 18,
    },
    recoveryCard: { gap: 12, marginBottom: 16 },
    tipsTitle: {
      color: colors.text,
      fontSize: 15,
      fontWeight: '800',
      marginBottom: 8,
    },
    tipsText: {
      color: colors.textMuted,
      fontSize: 13,
      fontWeight: '500',
      lineHeight: 20,
    },
  });
}
