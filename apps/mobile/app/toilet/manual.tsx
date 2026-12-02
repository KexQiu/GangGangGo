import { usePreventRemove } from '@react-navigation/native';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import { useCallback, useRef, useState } from 'react';
import { Alert } from 'react-native';

import { authSessionContext } from '../../src/api/sessionContext';
import { AppTopBar } from '../../src/components/AppTopBar';
import { Screen } from '../../src/components/Screen';
import { useAuthStore } from '../../src/features/account/authStore';
import { getObservationMoment, type ManualRecordTime } from '../../src/features/toilet/manualObservationTime';
import { ToiletRecordForm } from '../../src/features/toilet/ToiletRecordForm';
import { emptyToiletRecordDraft, sameToiletRecordFields } from '../../src/features/toilet/toiletRecordLogic';
import { finishToiletRecordNavigation } from '../../src/features/toilet/finishToiletRecordNavigation';
import { useToiletStore } from '../../src/features/toilet/toiletStore';
import type { ToiletRecordDraft } from '../../src/features/toilet/toiletTypes';
import { routes } from '../../src/navigation/routes';
import { buildLocalDateRange } from '../../src/storage/dateRange';

export default function ManualToiletScreen() {
  const { date } = useLocalSearchParams<{ date?: string }>();
  const ready = useAuthStore((state) => state.hasHydrated && !state.isLoading);
  const generation = useAuthStore(() => authSessionContext.getGeneration());
  return (
    <Screen>
      <AppTopBar fallbackHref={routes.home} title="补记排便观察" />
      {ready ? <ManualEntry key={`${generation}:${date ?? ''}`} date={date} generation={generation} /> : null}
    </Screen>
  );
}

function ManualEntry({ date, generation }: { date?: string; generation: number }) {
  const router = useRouter();
  const navigation = useNavigation();
  const [id] = useState(() => `manual-${randomUUID()}`);
  const [initialValue] = useState(() => emptyToiletRecordDraft(null));
  const [initialMoment] = useState(() => {
    const now = new Date();
    const today = getObservationMoment(now, undefined, 'day');
    return date && date < today.date && date >= buildLocalDateRange(90, now).fromDate ? { date, time: '' } : today;
  });
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const saved = useRef(false);
  const leavePromptOpen = useRef(false);
  const trackChanges = useCallback(
    (draft: ToiletRecordDraft, timeChanged: boolean) => {
      setDirty(timeChanged || !sameToiletRecordFields(initialValue, draft));
    },
    [initialValue],
  );

  usePreventRemove(dirty || busy, ({ data }) => {
    if (saved.current || !authSessionContext.isGenerationCurrent(generation)) {
      navigation.dispatch(data.action);
      return;
    }
    if (busy || leavePromptOpen.current) return;
    leavePromptOpen.current = true;
    Alert.alert(
      '放弃这条补记？',
      '刚才填写的观察尚未保存。',
      [
        {
          text: '继续填写',
          style: 'cancel',
          onPress: () => {
            leavePromptOpen.current = false;
          },
        },
        {
          text: '放弃',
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

  async function save(draft: ToiletRecordDraft, occurrence?: ManualRecordTime) {
    if (!occurrence) throw new Error('请选择观察的发生日期。');
    setBusy(true);
    try {
      await useToiletStore
        .getState()
        .addSession({ ...draft, ...occurrence, id, source: 'manual', startedAt: occurrence.endedAt }, { generation });
      authSessionContext.assertGeneration(generation);
      saved.current = true;
      await finishToiletRecordNavigation(
        { ...occurrence, outcome: draft.outcome },
        generation,
        () => navigation.isFocused(),
        () => {
          if (router.canGoBack()) router.back();
          else router.replace(routes.trends);
        },
      );
    } finally {
      if (authSessionContext.isGenerationCurrent(generation)) setBusy(false);
    }
  }

  return (
    <ToiletRecordForm
      initialValue={initialValue}
      manualMoment={initialMoment}
      disabled={busy}
      onDraftChange={trackChanges}
      onOpenSafety={() => router.push(routes.safety)}
      onSubmit={save}
      submitLabel="保存补记"
    />
  );
}
