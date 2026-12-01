import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../account/authStore';
import { useAppSettingsStore } from '../../settings/appSettingsStore';
import { startToiletLiveActivityLifecycle } from '../toiletLiveActivity';
import { useToiletTimerSessionStore } from '../toiletTimerSessionStore';

const device = vi.hoisted(() => ({
  change: (_state: string) => {},
  endAll: vi.fn(),
  reconcile: vi.fn(),
  read: vi.fn<() => string | null | Promise<string | null>>(() => null),
  recoverDraft: vi.fn(),
}));
vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  AppState: {
    addEventListener: (_name: string, cb: typeof device.change) => {
      device.change = cb;
      return { remove: () => {} };
    },
  },
}));
vi.mock('expo-sqlite/kv-store', () => ({ default: { getItem: device.read, setItem: vi.fn() } }));
vi.mock('../../account/authStore', async () => ({
  useAuthStore: (await import('zustand/vanilla')).createStore(() => ({ hasHydrated: true, isLoading: false })),
}));
vi.mock('../../../../modules/live-activity', () => ({ default: device }));
vi.mock('../toiletDraftService', () => ({ recoverCompletedToiletTimer: device.recoverDraft }));

const timer = {
  id: 'a',
  owner: null,
  startedAt: '2026-12-01T12:00:00Z',
  lastResumedAt: null,
  isPaused: true,
  liveActivityId: null,
  baseElapsedSeconds: 45,
};
let stop = () => {};

beforeEach(() => {
  vi.clearAllMocks();
  device.reconcile.mockResolvedValue('native-id');
  useAuthStore.setState({ hasHydrated: true, isLoading: false });
  useAppSettingsStore.getState().setToiletLiveActivityEnabled(false);
  useToiletTimerSessionStore.setState({ session: timer });
});
afterEach(() => stop());

it('shows an existing paused timer on opt-in and removes it on opt-out without changing its progress', async () => {
  stop = startToiletLiveActivityLifecycle();
  await vi.waitFor(() => expect(device.endAll).toHaveBeenCalledOnce());
  const settings = useAppSettingsStore.getState();
  settings.setToiletLiveActivityEnabled(true);
  await vi.waitFor(() => expect(useToiletTimerSessionStore.getState().session?.liveActivityId).toBe('native-id'));
  expect(device.reconcile).toHaveBeenCalledWith(null, timer.startedAt, 45, true, expect.any(Object));
  settings.setToiletLiveActivityEnabled(false);
  await vi.waitFor(() => expect(useToiletTimerSessionStore.getState().session).toEqual(timer));
  expect(device.endAll).toHaveBeenCalledTimes(2);
  expect(device.recoverDraft).toHaveBeenCalledOnce();
});

it('cleans up a late native creation after the user turns off lock-screen timing', async () => {
  let created!: (id: string) => void;
  device.reconcile.mockImplementationOnce(
    () =>
      new Promise<string>((resolve) => {
        created = resolve;
      }),
  );
  useAppSettingsStore.getState().setToiletLiveActivityEnabled(true);
  stop = startToiletLiveActivityLifecycle();
  await vi.waitFor(() => expect(device.reconcile).toHaveBeenCalledOnce());
  useAppSettingsStore.getState().setToiletLiveActivityEnabled(false);
  created('late-id');
  await vi.waitFor(() => expect(device.endAll).toHaveBeenCalled());
  expect(useToiletTimerSessionStore.getState().session).toEqual(timer);
});

it('remembers the lock-screen activity and retries if the system fails to dismiss it', async () => {
  useToiletTimerSessionStore.setState({ session: { ...timer, liveActivityId: 'native-id' } });
  device.endAll.mockRejectedValueOnce(new Error('ActivityKit unavailable'));
  stop = startToiletLiveActivityLifecycle();
  await vi.waitFor(() => expect(device.endAll).toHaveBeenCalledOnce());
  expect(useToiletTimerSessionStore.getState().session?.liveActivityId).toBe('native-id');
  device.change('active');
  await vi.waitFor(() => expect(useToiletTimerSessionStore.getState().session).toEqual(timer));
  expect(device.endAll).toHaveBeenCalledTimes(2);
});

it('waits for stored timer data and rechecks system availability on returning to the app', async () => {
  let finish!: (value: string) => void;
  device.read.mockImplementationOnce(
    () =>
      new Promise<string>((resolve) => {
        finish = resolve;
      }),
  );
  const restoring = useToiletTimerSessionStore.persist.rehydrate();
  useAppSettingsStore.getState().setToiletLiveActivityEnabled(true);
  device.reconcile.mockResolvedValueOnce(null);
  stop = startToiletLiveActivityLifecycle();
  await Promise.resolve();
  expect(device.reconcile).not.toHaveBeenCalled();
  finish(JSON.stringify({ version: 0, state: { session: timer } }));
  await restoring;
  await vi.waitFor(() => expect(device.reconcile).toHaveBeenCalledOnce());
  expect(useToiletTimerSessionStore.getState().session?.liveActivityId).toBeNull();
  device.change('active');
  await vi.waitFor(() => expect(useToiletTimerSessionStore.getState().session?.liveActivityId).toBe('native-id'));
});

it('publishes a newly started timer after launch and clears the display when the timer is discarded', async () => {
  useToiletTimerSessionStore.setState({ session: null });
  useAppSettingsStore.getState().setToiletLiveActivityEnabled(true);
  stop = startToiletLiveActivityLifecycle();
  await vi.waitFor(() => expect(device.endAll).toHaveBeenCalledOnce());
  const actions = useToiletTimerSessionStore.getState();
  const id = await actions.startSession(new Date().toISOString());
  await vi.waitFor(() =>
    expect(useToiletTimerSessionStore.getState().session).toMatchObject({ id, liveActivityId: 'native-id' }),
  );
  await actions.clearSession();
  await vi.waitFor(() => expect(device.endAll).toHaveBeenCalledTimes(2));
});

it('does not publish a stored timer belonging to another account', async () => {
  useAppSettingsStore.getState().setToiletLiveActivityEnabled(true);
  useToiletTimerSessionStore.setState({
    session: { ...timer, owner: { profileId: 'another-profile', userId: 'another-user' } },
  });
  stop = startToiletLiveActivityLifecycle();
  await vi.waitFor(() => expect(device.endAll).toHaveBeenCalledOnce());
  expect(device.reconcile).not.toHaveBeenCalled();
  expect(device.recoverDraft).not.toHaveBeenCalled();
});
