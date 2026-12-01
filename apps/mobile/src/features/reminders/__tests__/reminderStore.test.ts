import { beforeEach, expect, it, vi } from 'vitest';
import { defaultReminderSettings } from '../reminderLogic';
import { nextQuietRange, shiftQuietRange } from '../reminderPresentation';
import { useReminderStore } from '../reminderStore';

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  write: vi.fn(),
  permission: vi.fn(),
  request: vi.fn(),
  cancel: vi.fn(),
  confirmPause: vi.fn(),
  sync: vi.fn(),
}));
vi.mock('../../../storage/repositories/reminderRepository', () => ({
  getReminderSettings: mocks.read,
  upsertReminderSettings: mocks.write,
}));
vi.mock('../notificationService', () => ({
  cancelReminderNotifications: mocks.cancel,
  confirmTrainingRemindersPaused: mocks.confirmPause,
  getReminderPermissionState: mocks.permission,
  requestReminderPermission: mocks.request,
  syncReminderNotifications: mocks.sync,
}));
beforeEach(() => {
  vi.resetAllMocks();
  mocks.read.mockResolvedValue(defaultReminderSettings);
  mocks.permission.mockResolvedValue('granted');
  mocks.sync.mockResolvedValue({ scheduledCount: 11, nextReminderAt: 123 });
  useReminderStore.setState({
    settings: defaultReminderSettings,
    hasHydrated: false,
    isHydrating: false,
    isSyncing: false,
    error: null,
    retrySave: null,
    trainingPauseConfirmed: false,
    scheduledCount: 0,
    nextReminderAt: null,
  });
});

it('confirms a saved pause only after the system queue clears and retries without rewriting other settings', async () => {
  const initial = { ...defaultReminderSettings, kegelEnabled: true, kegelTimes: ['09:30'], sedentaryEnabled: true };
  mocks.read.mockResolvedValue(initial);
  mocks.sync.mockRejectedValueOnce(new Error('cancel failed'));
  await useReminderStore.getState().updateSettings({ kegelEnabled: false });
  expect(useReminderStore.getState()).toMatchObject({
    trainingPauseConfirmed: false,
    error: 'cancel failed',
    settings: { kegelEnabled: false, kegelTimes: initial.kegelTimes, sedentaryEnabled: true },
  });
  expect(mocks.confirmPause).not.toHaveBeenCalled();
  mocks.confirmPause.mockRejectedValueOnce(new Error('still scheduled'));
  await useReminderStore.getState().syncSchedule();
  expect(useReminderStore.getState()).toMatchObject({ error: 'still scheduled', trainingPauseConfirmed: false });
  await useReminderStore.getState().syncSchedule();
  expect(useReminderStore.getState()).toMatchObject({ error: null, trainingPauseConfirmed: true });
  expect(mocks.write).toHaveBeenCalledTimes(1);
});

it('applies rapid quiet-time changes to the last saved value, including while preferences are loading', async () => {
  const store = useReminderStore.getState();
  const move = () =>
    store.updateSettings(({ quietHoursRanges }) => ({
      quietHoursRanges: shiftQuietRange(quietHoursRanges, 'night', 'start', 15)!,
    }));
  await Promise.all([move(), move(), move()]);
  expect(useReminderStore.getState().settings.quietHoursRanges[0].start).toBe('23:15');
  await store.updateSettings(() => null);
  expect(useReminderStore.getState().scheduledCount).toBe(11);
  expect(mocks.write).toHaveBeenCalledTimes(3);
  const add = () =>
    store.updateSettings(({ quietHoursRanges }) => {
      const range = nextQuietRange(quietHoursRanges, 'custom');
      return range ? { quietHoursRanges: [...quietHoursRanges, range] } : null;
    });
  await Promise.all([add(), add(), add(), add()]);
  const ranges = useReminderStore.getState().settings.quietHoursRanges;
  expect(new Set(ranges.map((range) => range.id)).size).toBe(4);
  expect(ranges.map((range) => range.start)).toEqual(['19:00', '20:00', '21:00', '23:15']);
});

it('retries the unsaved change and only asks for permission after it is saved', async () => {
  mocks.write.mockRejectedValueOnce(new Error('disk full'));
  mocks.permission.mockResolvedValue('unknown');
  mocks.request.mockResolvedValue('granted');
  await useReminderStore.getState().updateSettings({ kegelEnabled: true }, true);
  expect(mocks.request).not.toHaveBeenCalled();
  await useReminderStore.getState().syncSchedule();
  await useReminderStore.getState().retrySave!();
  expect(mocks.request).toHaveBeenCalledOnce();
  expect(mocks.sync).toHaveBeenCalledOnce();
  expect(useReminderStore.getState().settings.kegelEnabled).toBe(true);
  expect(useReminderStore.getState().retrySave).toBeNull();
  mocks.permission.mockResolvedValue('blocked');
  await useReminderStore.getState().requestPermissionAndSync();
  expect(mocks.request).toHaveBeenCalledOnce();
  expect(useReminderStore.getState().permissionStatus).toBe('blocked');
});

it('applies a failed quiet-time adjustment once when retry is pressed twice', async () => {
  mocks.write.mockRejectedValueOnce(new Error('disk full'));
  await useReminderStore.getState().updateSettings(({ quietHoursRanges }) => ({
    quietHoursRanges: shiftQuietRange(quietHoursRanges, 'night', 'start', 15)!,
  }));
  const retry = useReminderStore.getState().retrySave!;
  await Promise.all([retry(), retry()]);
  expect(useReminderStore.getState().settings.quietHoursRanges[0].start).toBe('22:45');
  expect(mocks.write).toHaveBeenCalledTimes(2);
  expect(mocks.sync).toHaveBeenCalledOnce();
});

it('ignores a retry queued behind a newer reminder interval', async () => {
  mocks.write.mockRejectedValueOnce(new Error('disk full'));
  const store = useReminderStore.getState();
  await store.updateSettings({ sedentaryIntervalMinutes: 45 });
  const retry = useReminderStore.getState().retrySave!;
  await Promise.all([store.updateSettings({ sedentaryIntervalMinutes: 90 }), retry()]);
  expect(useReminderStore.getState().settings.sedentaryIntervalMinutes).toBe(90);
  expect(mocks.write).toHaveBeenCalledTimes(2);
});

it('keeps a fresh retry available when storage still fails during a double press', async () => {
  mocks.write.mockRejectedValueOnce(new Error('disk full')).mockRejectedValueOnce(new Error('still full'));
  await useReminderStore.getState().updateSettings({ sedentaryEnabled: true });
  const retry = useReminderStore.getState().retrySave!;
  await Promise.all([retry(), retry()]);
  expect(useReminderStore.getState().error).toBe('still full');
  expect(mocks.write).toHaveBeenCalledTimes(2);
  await useReminderStore.getState().retrySave!();
  expect(useReminderStore.getState().settings.sedentaryEnabled).toBe(true);
  expect(mocks.sync).toHaveBeenCalledOnce();
});

it('serializes quick enable/disable and setting writes so the last plan wins', async () => {
  let release!: () => void;
  mocks.sync.mockImplementationOnce(
    () =>
      new Promise<{ scheduledCount: number; nextReminderAt: number }>((resolve) => {
        release = () => resolve({ scheduledCount: 11, nextReminderAt: 123 });
      }),
  );
  const first = useReminderStore.getState().updateSettings({ sedentaryEnabled: true });
  const second = useReminderStore.getState().updateSettings({ sedentaryEnabled: false });
  await vi.waitFor(() => expect(mocks.sync).toHaveBeenCalledOnce());
  expect(mocks.write).toHaveBeenCalledOnce();
  release();
  await Promise.all([first, second]);
  expect(mocks.sync.mock.calls.map(([settings]) => settings.sedentaryEnabled)).toEqual([true, false]);
  expect(useReminderStore.getState().settings.sedentaryEnabled).toBe(false);
});
it('keeps the saved setting after disk failure and exposes retry instead of stale success', async () => {
  mocks.write.mockRejectedValueOnce(new Error('disk full'));
  await useReminderStore.getState().updateSettings({ sedentaryEnabled: true });
  expect(mocks.sync).not.toHaveBeenCalled();
  expect(useReminderStore.getState()).toMatchObject({
    error: 'disk full',
    nextReminderAt: null,
    settings: { sedentaryEnabled: false },
  });
  await useReminderStore.getState().updateSettings({ sedentaryEnabled: true });
  expect(useReminderStore.getState()).toMatchObject({ error: null, nextReminderAt: 123 });
});
it('clears notifications and next-time status after permission is revoked', async () => {
  await useReminderStore.getState().hydrate();
  mocks.permission.mockResolvedValue('denied');
  await useReminderStore.getState().syncSchedule();
  expect(mocks.cancel).toHaveBeenCalledOnce();
  expect(useReminderStore.getState()).toMatchObject({
    permissionStatus: 'denied',
    scheduledCount: 0,
    nextReminderAt: null,
  });
});
it('allows hydration retry without overwriting settings after a read failure', async () => {
  mocks.read.mockRejectedValueOnce(new Error('read failed'));
  await useReminderStore.getState().hydrate();
  expect(useReminderStore.getState().hasHydrated).toBe(false);
  await useReminderStore.getState().hydrate();
  expect(useReminderStore.getState().hasHydrated).toBe(true);
});

it('keeps training reminders disabled with their original times after schedule refresh and hydration', async () => {
  await useReminderStore.getState().updateSettings({ kegelEnabled: true, kegelTimes: ['10:00', '19:30'] });
  const refreshing = useReminderStore.getState().syncSchedule();
  const stopping = useReminderStore.getState().updateSettings({ kegelEnabled: false });
  await Promise.all([refreshing, stopping]);
  const saved = useReminderStore.getState().settings;
  expect(saved).toMatchObject({ kegelEnabled: false, kegelTimes: ['10:00', '19:30'] });
  mocks.read.mockResolvedValue(saved);
  mocks.sync.mockClear();
  useReminderStore.setState({ hasHydrated: false });
  await useReminderStore.getState().hydrate();
  await useReminderStore.getState().syncSchedule();
  expect(mocks.sync.mock.calls.every(([configuration]) => !configuration.kegelEnabled)).toBe(true);
});
