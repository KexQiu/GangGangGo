import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { refreshWatchPage } from '../watchSyncService';

const native = vi.hoisted(() => ({ status: vi.fn(), debug: vi.fn(), send: vi.fn() }));
const refreshAccount = vi.hoisted(() => vi.fn());
vi.mock('../watchConnectivity', () => ({
  getWatchConnectivityStatus: native.status,
  getWatchConnectivityDebugInfo: native.debug,
  sendWatchTodayState: native.send,
}));
vi.mock('../watchEventHandler', () => ({ handleWatchEvent: vi.fn() }));
vi.mock('../watchStateBuilder', () => ({ buildWatchTodayState: () => ({ schemaVersion: 6 }) }));
vi.mock('../../account/accountQueryService', () => ({ refreshEntitlementsQuery: refreshAccount }));
vi.mock('../../account/authStore', () => ({ useAuthStore: { getState: () => ({ accessToken: 'test' }) } }));
vi.mock('../../training/trainingPreferencesStore', () => ({
  useTrainingPreferencesStore: { getState: () => ({ hasHydrated: true }) },
}));

const paired = { isSupported: true, isPaired: true, isWatchAppInstalled: true, isReachable: false };
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('__DEV__', false);
  native.status.mockResolvedValue(paired);
  native.send.mockResolvedValue({ sent: true });
});
afterEach(() => vi.unstubAllGlobals());

it.each(['isSupported', 'isPaired', 'isWatchAppInstalled'] as const)(
  'reports the local connection without an account request when %s is false',
  async (field) => {
    const status = { ...paired, [field]: false };
    native.status.mockResolvedValue(status);
    const publish = vi.fn();
    await refreshWatchPage('watch_page_focus', new AbortController().signal, publish);
    expect(publish).toHaveBeenCalledWith(status);
    expect(refreshAccount).not.toHaveBeenCalled();
    expect(native.send).not.toHaveBeenCalled();
  },
);

it('shows the connection before a failed online check and retries delivery when the watch is away', async () => {
  vi.stubGlobal('__DEV__', true);
  native.debug.mockResolvedValue({ ...paired, activationState: 'activated' });
  const publish = vi.fn();
  refreshAccount.mockImplementationOnce(async () => {
    expect(publish).toHaveBeenCalledWith(expect.objectContaining({ isPaired: true }));
    throw new Error('offline');
  });
  const { signal } = new AbortController();
  await expect(refreshWatchPage('watch_page_focus', signal, publish)).rejects.toThrow('offline');
  expect(native.send).not.toHaveBeenCalled();
  await expect(refreshWatchPage('watch_page_manual', signal, publish)).resolves.toEqual({ sent: true });
  expect(native.send).toHaveBeenCalledOnce();
});

it('does not start a transfer from a screen that closed while account permissions were loading', async () => {
  const request = new AbortController();
  refreshAccount.mockImplementationOnce(() => request.abort());
  await expect(refreshWatchPage('watch_page_focus', request.signal, vi.fn())).resolves.toBeNull();
  expect(native.send).not.toHaveBeenCalled();
});
