import { usePreventRemove } from '@react-navigation/native';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';

import { AppCard } from '../../../src/components/AppCard';
import { AppButton } from '../../../src/components/AppButton';
import { authSessionContext } from '../../../src/api/sessionContext';
import { useAuthStore } from '../../../src/features/account/authStore';
import { AppTopBar } from '../../../src/components/AppTopBar';
import { PageHeader } from '../../../src/components/PageHeader';
import { Screen } from '../../../src/components/Screen';
import { ToiletRecordForm } from '../../../src/features/toilet/ToiletRecordForm';
import { finishToiletRecordNavigation } from '../../../src/features/toilet/finishToiletRecordNavigation';
import { getObservationMoment, type ManualRecordTime } from '../../../src/features/toilet/manualObservationTime';
import {
  applyToiletRecordEdits,
  getEditableToiletRecordDraft,
  sameToiletRecordFields,
} from '../../../src/features/toilet/toiletRecordLogic';
import { useToiletStore } from '../../../src/features/toilet/toiletStore';
import { type ToiletRecordDraft, type ToiletSession } from '../../../src/features/toilet/toiletTypes';
import { getToiletSession, ToiletRecordChangedError } from '../../../src/storage/repositories/toiletRepository';
import { routes } from '../../../src/navigation/routes';
import { useAppTheme } from '../../../src/theme/themeProvider';

export default function ToiletRecordScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const ready = useAuthStore((state) => state.hasHydrated && !state.isLoading);
  const generation = useAuthStore(() => authSessionContext.getGeneration());
  const recordId = typeof id === 'string' ? id : '';
  return <RecordEditor key={`${generation}:${recordId}`} ready={ready} generation={generation} recordId={recordId} />;
}

function RecordEditor({ generation, ready, recordId }: { generation: number; ready: boolean; recordId: string }) {
  const router = useRouter();
  const navigation = useNavigation();
  const { colors } = useAppTheme();
  const styles = createStyles(colors);
  const [session, setSession] = useState<ToiletSession | null>(null);
  const [readAttempt, setReadAttempt] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const operation = useRef(false);
  const committed = useRef(false);
  const leavePromptOpen = useRef(false);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    setIsLoading(true);
    setSession(null);
    setError(null);
    setConflict(false);
    setDirty(false);
    void getToiletSession(recordId)
      .then((record) => {
        if (active && authSessionContext.isGenerationCurrent(generation)) setSession(record);
      })
      .catch(() => {
        if (active) setError('这次没能读到记录，可以再试一次。');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [generation, readAttempt, ready, recordId]);

  const trackChanges = useCallback(
    (draft: ToiletRecordDraft, timeChanged: boolean) => {
      setDirty(
        timeChanged || Boolean(session && !sameToiletRecordFields(getEditableToiletRecordDraft(session), draft)),
      );
    },
    [session],
  );

  usePreventRemove(dirty || busy, ({ data }) => {
    if (committed.current || !authSessionContext.isGenerationCurrent(generation)) {
      navigation.dispatch(data.action);
      return;
    }
    if (operation.current || leavePromptOpen.current) return;
    leavePromptOpen.current = true;
    Alert.alert(
      '还有修改没保存',
      '要回去接着改，还是放弃这次修改？',
      [
        {
          text: '接着改',
          style: 'cancel',
          onPress: () => {
            leavePromptOpen.current = false;
          },
        },
        {
          text: '放弃修改',
          style: 'destructive',
          onPress: () => {
            leavePromptOpen.current = false;
            if (navigation.isFocused() && authSessionContext.isGenerationCurrent(generation))
              navigation.dispatch(data.action);
          },
        },
      ],
      { cancelable: false },
    );
  });

  function finishEditing() {
    committed.current = true;
    if (!navigation.isFocused() || !authSessionContext.isGenerationCurrent(generation)) return;
    if (router.canGoBack()) router.back();
    else router.replace(routes.trends);
  }

  async function changeRecord(draft?: ToiletRecordDraft, occurrence?: ManualRecordTime) {
    if (!session || operation.current || !navigation.isFocused() || !authSessionContext.isGenerationCurrent(generation))
      return;
    operation.current = true;
    setBusy(true);
    setError(null);
    try {
      const target = { generation, original: session };
      if (!draft) await useToiletStore.getState().deleteSession(session.id, target);
      else {
        const edited = applyToiletRecordEdits(session, draft);
        const timeChanged =
          occurrence &&
          (occurrence.endedAt !== session.endedAt ||
            occurrence.timePrecision !== (session.timePrecision ?? 'minute') ||
            occurrence.localDate !== session.localDate);
        if (edited !== session || timeChanged) {
          const correctTimerEnd = Boolean(occurrence && timeChanged && session.source !== 'manual');
          const next =
            session.source === 'manual' && occurrence
              ? { ...edited, ...occurrence, startedAt: occurrence.endedAt }
              : correctTimerEnd
                ? { ...edited, ...draft, ...occurrence, source: 'timer' as const }
                : edited;
          await useToiletStore.getState().updateSession(next, { ...target, correctTimerEnd });
          if (next.outcome === 'passed' && (session.outcome !== 'passed' || next.localDate !== session.localDate)) {
            committed.current = true;
            await finishToiletRecordNavigation(next, generation, () => navigation.isFocused(), finishEditing);
            return;
          }
        }
      }
      finishEditing();
    } catch (reason) {
      if (!authSessionContext.isGenerationCurrent(generation)) return;
      if (reason instanceof ToiletRecordChangedError) setConflict(true);
      else setError(draft ? '修改没能保存，你选的内容还在，可以再试一次。' : '这条记录没能删除，可以再试一次。');
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }

  function confirmDelete() {
    if (!session || operation.current) return;
    Alert.alert('删除这条记录？', '删除后无法恢复，当天的统计也会更新。', [
      { style: 'cancel', text: '保留' },
      { style: 'destructive', text: '删除', onPress: () => void changeRecord() },
    ]);
  }

  function reloadRecord() {
    if (!dirty) return setReadAttempt((n) => n + 1);
    Alert.alert('重新读取这条记录？', '刚才没保存的修改会被替换。', [
      { text: '接着看', style: 'cancel' },
      { text: '重新读取', onPress: () => setReadAttempt((n) => n + 1) },
    ]);
  }

  return (
    <Screen>
      <AppTopBar
        fallbackHref={routes.trends}
        right={
          session && ready ? (
            <Pressable
              accessibilityLabel="删除本次记录"
              accessibilityRole="button"
              disabled={busy || conflict}
              accessibilityState={{ disabled: busy || conflict }}
              onPress={confirmDelete}
              style={({ pressed }) => [styles.headerDeleteButton, pressed ? styles.headerDeleteButtonPressed : null]}
            >
              <Text style={styles.headerDeleteText}>删除</Text>
            </Pressable>
          ) : null
        }
        title="本次记录"
      />
      {isLoading ? (
        <AppCard muted style={styles.statusCard}>
          <Text style={styles.statusTitle}>正在读取本次记录…</Text>
        </AppCard>
      ) : null}

      {!isLoading && !session ? (
        <AppCard style={styles.statusCard}>
          <Text style={styles.statusTitle}>{error ? '记录读取失败' : '这条记录已不在本机'}</Text>
          <Text style={styles.statusBody}>{error ?? '可能已在其他页面删除。'}</Text>
          {error ? (
            <AppButton variant="secondary" onPress={() => setReadAttempt((n) => n + 1)}>
              重新读取
            </AppButton>
          ) : null}
        </AppCard>
      ) : null}

      {session && !isLoading && ready ? (
        <>
          <PageHeader
            subtitle={
              session.timePrecision === 'day'
                ? `${session.localDate ?? getObservationMoment(new Date(session.endedAt)).date} · 仅记日期`
                : `记录于 ${formatSessionDate(session.endedAt)}`
            }
            title="改一下这条记录"
          />
          <ToiletRecordForm
            key={readAttempt}
            disabled={busy || conflict}
            onDraftChange={trackChanges}
            initialValue={getEditableToiletRecordDraft(session)}
            timerRecord={session.source === 'manual' ? undefined : session}
            legacyRecord={session.source ? undefined : session}
            manualMoment={
              session.source === 'manual'
                ? getObservationMoment(new Date(session.endedAt), session.localDate, session.timePrecision)
                : undefined
            }
            recordedLocalDate={session.localDate}
            recordedAt={session.endedAt}
            onOpenSafety={() => router.push(routes.safety)}
            onSubmit={changeRecord}
            submitLabel="保存修改"
          />
          {conflict ? (
            <AppCard style={styles.statusCard}>
              <Text accessibilityRole="alert" style={styles.statusTitle}>
                这条记录在别处改动过了
              </Text>
              <Text style={styles.statusBody}>先看看最新内容，再决定要改什么。</Text>
              <AppButton variant="secondary" onPress={reloadRecord}>
                查看最新记录
              </AppButton>
            </AppCard>
          ) : null}
          {error ? (
            <Text accessibilityLiveRegion="polite" style={styles.errorText}>
              {error}
            </Text>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

type ThemeColors = ReturnType<typeof useAppTheme>['colors'];

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    errorText: {
      color: colors.danger,
      fontSize: 13,
      fontWeight: '700',
      marginTop: 14,
    },
    headerDeleteButton: {
      alignItems: 'center',
      backgroundColor: colors.dangerSoft,
      borderRadius: 20,
      justifyContent: 'center',
      minHeight: 44,
      paddingHorizontal: 11,
    },
    headerDeleteButtonPressed: {
      opacity: 0.85,
    },
    headerDeleteText: {
      color: colors.danger,
      fontSize: 13,
      fontWeight: '900',
    },
    statusBody: {
      color: colors.textMuted,
      fontSize: 13,
      fontWeight: '600',
      lineHeight: 19,
      marginTop: 5,
      textAlign: 'center',
    },
    statusCard: {
      alignItems: 'center',
      marginTop: 20,
      padding: 20,
    },
    statusButton: {
      alignSelf: 'stretch',
      marginTop: 16,
    },
    statusTitle: {
      color: colors.text,
      fontSize: 16,
      fontWeight: '900',
      textAlign: 'center',
    },
  });
}

function formatSessionDate(value: string) {
  const date = new Date(value);
  return `${date.getFullYear()} 年 ${date.getMonth() + 1} 月 ${date.getDate()} 日 ${date
    .getHours()
    .toString()
    .padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;
}
