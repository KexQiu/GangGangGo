import { useTrainingPreferencesStore } from '../training/trainingPreferencesStore';
import { buildWatchTodayState } from './watchStateBuilder';
import { refreshEntitlementsQuery } from '../account/accountQueryService';
import { useAuthStore } from '../account/authStore';
import {
  addWatchConnectivityEventListener,
  getWatchConnectivityDebugInfo,
  getWatchConnectivityStatus,
  replyToWatchMessage,
  sendWatchTodayState,
} from './watchConnectivity';
import { useWatchDebugStore } from './watchDebugStore';
import { handleWatchEvent } from './watchEventHandler';
import { createInvalidWatchPayloadAck, extractWatchEvent } from './watchMessageParser';
import type { WatchConnectivityDebugInfo, WatchConnectivityStatus, WatchSyncResult } from './watchTypes';

let eventListenerStarted = false;

export async function syncWatchTodayState(now = new Date(), source = 'auto'): Promise<WatchSyncResult> {
  if (!useTrainingPreferencesStore.getState().hasHydrated) await useTrainingPreferencesStore.getState().hydrate();
  const state = buildWatchTodayState(now);
  useWatchDebugStore.getState().recordBuiltState(state);
  const result = await sendWatchTodayState(state);
  useWatchDebugStore.getState().recordSyncResult(result, source);

  return result;
}

export function canSendWatchState(status: WatchConnectivityStatus | null) {
  return Boolean(status?.isSupported && status.isPaired && status.isWatchAppInstalled);
}

export async function refreshWatchPage(
  source: 'watch_page_focus' | 'watch_page_manual',
  signal: AbortSignal,
  onConnection: (status: WatchConnectivityStatus | WatchConnectivityDebugInfo) => void,
) {
  const status = __DEV__ ? await getWatchConnectivityDebugInfo() : await getWatchConnectivityStatus();
  if (signal.aborted) return null;
  onConnection(status);
  if (!canSendWatchState(status)) return null;

  const { accessToken } = useAuthStore.getState();
  if (accessToken) await refreshEntitlementsQuery(accessToken);
  if (signal.aborted) return null;
  return syncWatchTodayState(new Date(), source);
}

export function startWatchConnectivityEventListener() {
  if (eventListenerStarted) {
    return;
  }

  const subscription = addWatchConnectivityEventListener((payload) => {
    void handleIncomingWatchPayload(payload).catch(() => undefined);
  });

  eventListenerStarted = Boolean(subscription);
}

async function handleIncomingWatchPayload(payload: unknown) {
  useWatchDebugStore.getState().recordIncomingPayload(payload);
  const replyId = extractReplyId(payload);

  if (!useTrainingPreferencesStore.getState().hasHydrated) await useTrainingPreferencesStore.getState().hydrate();
  if (isWatchStateRequest(payload)) {
    const state = buildWatchTodayState();
    const stateJson = JSON.stringify(state);
    useWatchDebugStore.getState().recordBuiltState(state);
    const ack = {
      eventId: 'request_today_state',
      state,
      stateJson,
      status: 'accepted',
    } as const;
    useWatchDebugStore.getState().recordAck(ack);
    await replyToWatchMessage(replyId, ack);
    void syncWatchTodayState(new Date(), 'watch_state_request');
    return;
  }

  const event = extractWatchEvent(payload);

  if (!event) {
    const ack = createInvalidWatchPayloadAck(payload);
    useWatchDebugStore.getState().recordAck(ack);
    await replyToWatchMessage(replyId, ack);
    return;
  }

  const ack = await handleWatchEvent(event);
  const state = buildWatchTodayState();
  const stateJson = JSON.stringify(state);
  const ackWithState = {
    ...ack,
    state,
    stateJson,
  };
  useWatchDebugStore.getState().recordBuiltState(state);
  useWatchDebugStore.getState().recordAck(ackWithState);
  await replyToWatchMessage(replyId, ackWithState);
  await sendWatchTodayState(state);
}

function isWatchStateRequest(payload: unknown): boolean {
  if (!payload || typeof payload !== 'object') {
    return false;
  }

  return (payload as { type?: unknown }).type === 'request_today_state';
}

function extractReplyId(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object') {
    return undefined;
  }

  const replyId = (payload as { replyId?: unknown }).replyId;

  return typeof replyId === 'string' ? replyId : undefined;
}
