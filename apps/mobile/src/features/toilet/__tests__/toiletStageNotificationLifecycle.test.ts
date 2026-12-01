import { beforeEach, expect, it, vi } from 'vitest';
import { authSessionContext } from '../../../api/sessionContext';
import { useAuthStore } from '../../account/authStore';
import { useToiletTimerSessionStore } from '../toiletTimerSessionStore';
import { startToiletStageNotificationLifecycle } from '../toiletStageNotificationLifecycle';

const device = vi.hoisted(() => ({
  change: (_state: string) => {},
  cancel: vi.fn(),
  schedule: vi.fn(),
  remove: vi.fn(),
}));
vi.mock('react-native', () => ({
  AppState: {
    currentState: 'active',
    addEventListener: (_name: string, handler: typeof device.change) => {
      device.change = handler;
      return { remove: device.remove };
    },
  },
}));
vi.mock('expo-sqlite/kv-store', () => ({ default: { getItem: () => null, setItem: vi.fn() } }));
vi.mock('../../account/authStore', async () => ({
  useAuthStore: (await import('zustand/vanilla')).createStore(() => ({ hasHydrated: true, isLoading: false })),
}));
vi.mock('../toiletStageNotificationService', () => ({
  cancelToiletStageNotifications: device.cancel,
  syncToiletStageNotifications: device.schedule,
}));
beforeEach(() => {
  vi.resetAllMocks();
  const generation = authSessionContext.beginTransition();
  authSessionContext.completeAnonymousTransition(generation);
  useToiletTimerSessionStore.setState({ session: null });
  useToiletTimerSessionStore.getState().startSession(new Date(Date.now() - 8000).toISOString());
});

it('cancels a sleeping timer’s reminders after an in-flight schedule and a pause from another screen', async () => {
  let finish!: () => void;
  device.schedule.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const stop = startToiletStageNotificationLifecycle();
  try {
    await vi.waitFor(() => expect(device.cancel).toHaveBeenCalledOnce());
    device.change('background');
    await vi.waitFor(() => expect(device.schedule).toHaveBeenCalledOnce());
    useToiletTimerSessionStore.getState().pauseSession(8);
    expect(device.cancel).toHaveBeenCalledTimes(1);
    finish();
    await vi.waitFor(() => expect(device.cancel).toHaveBeenCalledTimes(2));
    device.change('active');
    expect(device.schedule).toHaveBeenCalledTimes(1);
  } finally {
    stop();
  }
});

it('keeps a timer belonging to another profile out of the notification schedule', async () => {
  const stop = startToiletStageNotificationLifecycle();
  try {
    const generation = authSessionContext.beginTransition();
    authSessionContext.activate({ generation, userId: 'B', profileId: 'profile-B', accessToken: 'B' });
    useAuthStore.setState({ isLoading: false });
    device.change('background');
    await vi.waitFor(() => expect(device.cancel).toHaveBeenCalledOnce());
    expect(device.schedule).not.toHaveBeenCalled();
  } finally {
    stop();
  }
});
