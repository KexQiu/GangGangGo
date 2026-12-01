import { Text, View } from 'react-native';

import type { WatchConnectivityStatus, WatchSyncResult, WatchTodayState } from '../watchTypes';
import { useAppTheme } from '../../../theme/themeProvider';
import { createStyles } from '../styles/watchStyles';

export function StatusRow({ label, value }: { label: string; value: string }) {
  const { colors } = useAppTheme();
  const styles = createStyles(colors);

  return (
    <View style={styles.statusRow}>
      <Text style={styles.statusLabel}>{label}</Text>
      <Text style={styles.statusValue}>{value}</Text>
    </View>
  );
}

export function formatWatchStatus(status: WatchConnectivityStatus): string {
  if (!status.isPaired) {
    return '还没找到配对的 Apple Watch。请先在 iPhone 上配对。';
  }

  if (!status.isWatchAppInstalled) {
    return '手表上还没装小提督，先到 Apple Watch 上装一下吧。';
  }

  return status.isReachable ? '手表连上了。' : '这会儿连不上手表。要发的内容会先等着，连上后再同步。';
}

export function formatSyncResultMessage(result: WatchSyncResult): string {
  if (result.sent) {
    return '今天的状态已发出，手表收到后会更新。';
  }

  switch (result.reason) {
    case 'watch_app_not_installed':
      return '请先在 Apple Watch 上安装小提督。';
    case 'watch_connectivity_unavailable':
      return '这台设备无法连接 Apple Watch。请在配对的 iPhone 上打开小提督。';
    case 'watch_not_paired':
      return '还没找到配对的 Apple Watch。请先在 iPhone 上配对。';
    case 'watch_session_unavailable':
      return '这次没能连上 Apple Watch。请稍后再试。';
    default:
      return '这次没同步到手表，等一会儿再试吧。';
  }
}

export function formatToiletState(state: Pick<WatchTodayState, 'toilet' | 'canUseActions'>): string {
  const sessionCountText = `${state.toilet.sessionCount} 次`;

  if (!state.canUseActions || !state.toilet.isRunning) {
    return sessionCountText;
  }

  return state.toilet.isPaused ? `${sessionCountText} · 已暂停` : `${sessionCountText} · 进行中`;
}

export function formatBoolean(value: boolean | undefined): string {
  if (value === undefined) {
    return '未知';
  }

  return value ? '是' : '否';
}

export function formatBundleList(values: string[] | undefined): string {
  if (!values || values.length === 0) {
    return '无';
  }

  return values.join(', ');
}

export function formatDebugTime(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function DebugRow({ label, value }: { label: string; value: string }) {
  const { colors } = useAppTheme();
  const styles = createStyles(colors);

  return (
    <View style={styles.debugRow}>
      <Text style={styles.debugLabel}>{label}</Text>
      <Text style={styles.debugValue}>{value}</Text>
    </View>
  );
}
