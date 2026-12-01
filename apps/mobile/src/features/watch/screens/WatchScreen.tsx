import {
  DebugRow,
  StatusRow,
  formatBoolean,
  formatBundleList,
  formatDebugTime,
  formatSyncResultMessage,
  formatToiletState,
  formatWatchStatus,
} from '../sections/WatchStatusSections';
import { createStyles } from '../styles/watchStyles';
import { useFocusEffect, useRouter } from 'expo-router';
import { Bug, RefreshCw, Watch } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import { AppState, Text, View } from 'react-native';

import { AppButton } from '../../../components/AppButton';
import { AppCard } from '../../../components/AppCard';
import { AppTopBar } from '../../../components/AppTopBar';
import { PageHeader } from '../../../components/PageHeader';
import { PageSection, PageStack } from '../../../components/PageStack';
import { Screen } from '../../../components/Screen';
import { canAccessFeature } from '../../../features/account/accountModel';
import { useCurrentUserQuery, useEntitlementsQuery } from '../../../features/account/accountQueries';
import { useAuthStore } from '../../account/authStore';
import { useWatchDebugStore } from '../../../features/watch/watchDebugStore';
import { canSendWatchState, refreshWatchPage } from '../watchSyncService';
import { getWatchTodayPreview } from '../watchStateBuilder';
import { type WatchConnectivityDebugInfo, type WatchConnectivityStatus } from '../../../features/watch/watchTypes';
import { routes } from '../../../navigation/routes';
import { useAppTheme } from '../../../theme/themeProvider';
import { trackGrowthEvent } from '../../growth/growthEventTracker';

export default function WatchScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const styles = createStyles(colors);
  const isDevelopment = __DEV__;
  const user = useCurrentUserQuery().data;
  const signedIn = useAuthStore((state) => Boolean(state.accessToken));
  const accountReady = useAuthStore((state) => state.hasHydrated && !state.isLoading);
  const entitlementsQuery = useEntitlementsQuery({ enabled: false });
  const entitlements = entitlementsQuery.data;
  const canUseActions = Boolean(user) && canAccessFeature(entitlements, 'watchActions');
  const [status, setStatus] = useState<WatchConnectivityStatus | null>(null);
  const [debugInfo, setDebugInfo] = useState<WatchConnectivityDebugInfo | null>(null);
  const [todayState, setTodayState] = useState(() => getWatchTodayPreview());
  const [message, setMessage] = useState<string | null>(null);
  const [progress, setProgress] = useState<'checking' | 'syncing' | null>(null);
  const [connectionFailed, setConnectionFailed] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const lastAck = useWatchDebugStore((state) => state.lastAck);
  const lastBuiltState = useWatchDebugStore((state) => state.lastBuiltState);
  const lastConnectivityStatus = useWatchDebugStore((state) => state.lastConnectivityStatus);
  const lastIncomingPayload = useWatchDebugStore((state) => state.lastIncomingPayload);
  const lastSyncResult = useWatchDebugStore((state) => state.lastSyncResult);
  const logs = useWatchDebugStore((state) => state.logs);
  const recordConnectivityStatus = useWatchDebugStore((state) => state.recordConnectivityStatus);
  const stateJson = isDevelopment ? JSON.stringify(lastBuiltState ?? todayState, null, 2) : '';
  const heroBody = connectionFailed
    ? '没能读到手表的连接状态，可以再检查一次。'
    : status === null
      ? '正在检查手表连接…'
      : status.isSupported
        ? formatWatchStatus(status)
        : '这台设备无法连接 Apple Watch。请在配对的 iPhone 上打开小提督。';
  const canSend = canSendWatchState(status);

  const refresh = useCallback(
    async (source: 'watch_page_focus' | 'watch_page_manual') => {
      if (!accountReady || pending.current) return;
      const request = new AbortController();
      pending.current = request;
      setProgress('checking');
      setMessage(null);
      let readConnection = false;
      try {
        const result = await refreshWatchPage(source, request.signal, (next) => {
          readConnection = true;
          setConnectionFailed(false);
          setDebugInfo('activationState' in next ? next : null);
          setStatus(next);
          recordConnectivityStatus(next);
          setTodayState(getWatchTodayPreview());
          if (canSendWatchState(next)) setProgress('syncing');
        });
        if (request.signal.aborted || !result) return;
        setTodayState(getWatchTodayPreview());
        if (source === 'watch_page_manual' || !result.sent) {
          setMessage(formatSyncResultMessage(result));
        }
      } catch {
        if (request.signal.aborted) return;
        if (readConnection) {
          setMessage('这次没能同步今天的状态，可以再试一次。');
        } else {
          setStatus(null);
          setDebugInfo(null);
          setConnectionFailed(true);
        }
      } finally {
        if (!request.signal.aborted) {
          pending.current = null;
          setProgress(null);
        }
      }
    },
    [accountReady, recordConnectivityStatus],
  );

  useFocusEffect(
    useCallback(() => {
      trackGrowthEvent('watch_opened', { feature: 'watch', source: 'watch' });
    }, []),
  );
  useFocusEffect(
    useCallback(() => {
      void refresh('watch_page_focus');
      const foreground = AppState.addEventListener('change', (state) => {
        if (state === 'active') void refresh('watch_page_focus');
      });
      return () => {
        foreground.remove();
        pending.current?.abort();
        pending.current = null;
        setProgress(null);
      };
    }, [refresh]),
  );

  return (
    <Screen>
      <AppTopBar fallbackHref={routes.me} title="Apple Watch" />
      <PageHeader title="Apple Watch 联动" />

      <PageStack gap="regular">
        <AppCard muted style={styles.heroCard}>
          <View style={styles.heroIcon}>
            <Watch color={colors.primaryPressed} size={30} strokeWidth={2.4} />
          </View>
          <Text style={styles.heroTitle}>手表连接</Text>
          <Text accessibilityLiveRegion="polite" style={styles.heroBody}>
            {heroBody}
          </Text>
        </AppCard>

        {accountReady && !signedIn ? (
          <AppCard style={styles.noticeCard}>
            <Text style={styles.noticeTitle}>先登录小提督</Text>
            <Text style={styles.noticeBody}>
              登录后，可以把今天的状态同步到手表，也能在手表上训练、打卡和操作计时。
            </Text>
            <AppButton onPress={() => router.push(routes.me)}>去登录</AppButton>
          </AppCard>
        ) : null}

        {canSend && user && entitlements && !canUseActions ? (
          <AppCard style={styles.noticeCard}>
            <Text style={styles.noticeTitle}>手表操作暂不可用</Text>
            <Text style={styles.noticeBody}>今天的状态还能同步。想恢复手表上的操作，可以先点下面的同步按钮再试。</Text>
          </AppCard>
        ) : null}

        <PageSection
          subtitle="健康记录只同步今天的概况，比如次数和进度。便血、不适这些细节不会发给手表。"
          title="同步到手表的内容"
        >
          <AppCard style={styles.statusCard}>
            <StatusRow
              label="菊花抬"
              value={
                todayState.training.done
                  ? `已完成 · ${todayState.training.completedSets} 组`
                  : `${todayState.training.completedSets} 组`
              }
            />
            <View style={styles.divider} />
            <StatusRow label="小账本" value={`${todayState.habits.completion}/4`} />
            <View style={styles.divider} />
            <StatusRow label="蹲会儿" value={formatToiletState(todayState)} />
            <View style={styles.divider} />
            <StatusRow
              label="手表操作"
              value={
                !accountReady || (signedIn && !entitlements && entitlementsQuery.isFetching)
                  ? '读取中'
                  : signedIn && !entitlements
                    ? '尚未确认'
                    : todayState.canUseActions
                      ? '已启用'
                      : signedIn
                        ? '暂不可用'
                        : '登录后可用'
              }
            />
          </AppCard>
        </PageSection>

        <AppCard style={styles.actionCard}>
          <View style={styles.actionHeader}>
            <RefreshCw color={colors.info} size={22} strokeWidth={2.4} />
            <View style={styles.copy}>
              <Text style={styles.actionTitle}>同步到手表</Text>
              <Text style={styles.actionBody}>配对并安装小提督后，就可以把今天的记录概况发到手表。</Text>
            </View>
          </View>
          {message ? (
            <Text accessibilityLiveRegion="polite" style={styles.message}>
              {message}
            </Text>
          ) : null}
          <AppButton
            disabled={!accountReady || progress !== null}
            onPress={() => void refresh('watch_page_manual')}
            variant="secondary"
          >
            {progress === 'checking'
              ? '正在检查…'
              : progress === 'syncing'
                ? '同步中…'
                : canSend
                  ? '现在同步'
                  : '重新检查连接'}
          </AppButton>
        </AppCard>

        {isDevelopment ? (
          <PageSection subtitle="用于定位 App 到 Watch、Watch 到 App 的同步链路。" title="联动调试">
            <AppCard style={styles.debugCard}>
              <View style={styles.actionHeader}>
                <Bug color={colors.privacy} size={22} strokeWidth={2.4} />
                <View style={styles.copy}>
                  <Text style={styles.actionTitle}>连接状态</Text>
                  <Text style={styles.actionBody}>这些值来自 iPhone 原生 WatchConnectivity。</Text>
                </View>
              </View>
              <View style={styles.debugRows}>
                <StatusRow label="支持" value={formatBoolean((lastConnectivityStatus ?? status)?.isSupported)} />
                <StatusRow label="已配对" value={formatBoolean((lastConnectivityStatus ?? status)?.isPaired)} />
                <StatusRow
                  label="Watch App"
                  value={formatBoolean((lastConnectivityStatus ?? status)?.isWatchAppInstalled)}
                />
                <StatusRow label="可达" value={formatBoolean((lastConnectivityStatus ?? status)?.isReachable)} />
                <StatusRow label="激活" value={debugInfo?.activationState ?? '未知'} />
              </View>
            </AppCard>

            <AppCard style={styles.debugCard}>
              <Text style={styles.debugTitle}>最近记录</Text>
              <DebugRow
                label="最近构建"
                value={lastBuiltState ? formatDebugTime(lastBuiltState.generatedAt) : '暂无'}
              />
              <DebugRow
                label="最近发送"
                value={
                  lastSyncResult
                    ? `${lastSyncResult.sent ? '已发出' : '未发出'} · ${lastSyncResult.source}${lastSyncResult.reason ? ` · ${lastSyncResult.reason}` : ''}`
                    : '暂无'
                }
              />
              <DebugRow label="最近 Watch 消息" value={lastIncomingPayload ?? '暂无'} />
              <DebugRow label="最近 ACK" value={lastAck ? `${lastAck.status} · ${lastAck.eventId}` : '暂无'} />
              <DebugRow label="iPhone Bundle" value={debugInfo?.iPhoneBundleIdentifier ?? '未知'} />
              <DebugRow label="嵌入 Watch" value={formatBundleList(debugInfo?.embeddedWatchBundleIdentifiers)} />
              <DebugRow label="激活错误" value={debugInfo?.activationError ?? '无'} />
            </AppCard>

            <AppCard style={styles.debugCard}>
              <Text style={styles.debugTitle}>当前待同步 JSON</Text>
              <Text selectable style={styles.jsonText}>
                {stateJson}
              </Text>
            </AppCard>

            <AppCard style={styles.debugCard}>
              <Text style={styles.debugTitle}>事件日志</Text>
              {logs.length > 0 ? (
                logs.slice(0, 8).map((log) => (
                  <View key={log.id} style={styles.logItem}>
                    <View style={styles.logHeader}>
                      <Text style={styles.logTitle}>{log.title}</Text>
                      <Text style={styles.logTime}>{formatDebugTime(log.at)}</Text>
                    </View>
                    {log.detail ? <Text style={styles.logDetail}>{log.detail}</Text> : null}
                  </View>
                ))
              ) : (
                <Text style={styles.actionBody}>还没有同步日志。点一次同步或在 Watch 上操作后会出现记录。</Text>
              )}
            </AppCard>
          </PageSection>
        ) : null}
      </PageStack>
    </Screen>
  );
}
