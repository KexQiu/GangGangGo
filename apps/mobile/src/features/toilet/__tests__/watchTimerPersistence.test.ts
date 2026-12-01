import { beforeEach, describe, expect, it, vi } from 'vitest';
import { persistWatchTimerAction, useToiletTimerSessionStore } from '../toiletTimerSessionStore';

const storage = vi.hoisted(() => ({ getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() }));
vi.mock('expo-sqlite/kv-store', () => ({ default: storage }));
const session = {
  id: 'timer-A',
  owner: { userId: 'A', profileId: 'profile-A' },
  baseElapsedSeconds: 0,
  isPaused: false,
  lastResumedAt: '2026-09-28T00:00:00Z',
  liveActivityId: null,
  startedAt: '2026-09-28T00:00:00Z',
};
beforeEach(() => {
  storage.setItem.mockReset().mockResolvedValue(undefined);
  useToiletTimerSessionStore.setState({ session });
});

describe('Watch timer persistence', () => {
  it('preserves the same timer when reopened or paused and resumed twice from the phone', async () => {
    const actions = useToiletTimerSessionStore.getState();
    expect(await actions.startSession('2026-09-28T01:00:00Z')).toBeNull();
    expect(useToiletTimerSessionStore.getState().session).toBe(session);
    await actions.pauseSession(79);
    await actions.pauseSession(80);
    expect(useToiletTimerSessionStore.getState().session?.baseElapsedSeconds).toBe(79);
    await actions.resumeSession();
    const resumed = useToiletTimerSessionStore.getState().session;
    await actions.resumeSession();
    expect(useToiletTimerSessionStore.getState().session).toBe(resumed);
  });

  it('rolls back a phone start or discard that fails to reach local storage', async () => {
    const actions = useToiletTimerSessionStore.getState();
    storage.setItem.mockRejectedValueOnce(new Error('disk full'));
    await expect(actions.clearSession()).rejects.toThrow('disk full');
    expect(useToiletTimerSessionStore.getState().session).toBe(session);
    await actions.clearSession();
    storage.setItem.mockRejectedValueOnce(new Error('disk full'));
    await expect(actions.startSession(session.startedAt)).rejects.toThrow('disk full');
    expect(useToiletTimerSessionStore.getState().session).toBeNull();
  });

  it('waits for storage and restores the previous session on failure', async () => {
    let reject!: (error: Error) => void;
    storage.setItem.mockImplementationOnce(
      () =>
        new Promise((_resolve, fail) => {
          reject = fail;
        }),
    );
    let settled = false;
    const saving = persistWatchTimerAction(session.id, 'pause', 120);
    const assertion = expect(saving).rejects.toThrow('disk full');
    void saving.then(
      () => {
        settled = true;
      },
      () => {
        settled = true;
      },
    );
    await Promise.resolve();
    expect(settled).toBe(false);
    reject(new Error('disk full'));
    await assertion;
    expect(useToiletTimerSessionStore.getState().session).toEqual(session);
  });

  it('keeps the resume time stable when the same action is retried', async () => {
    await persistWatchTimerAction(session.id, 'pause', 120);
    await persistWatchTimerAction(session.id, 'resume', 120);
    const resumed = useToiletTimerSessionStore.getState().session;
    await persistWatchTimerAction(session.id, 'resume', 120);
    expect(useToiletTimerSessionStore.getState().session).toBe(resumed);
    expect(resumed?.baseElapsedSeconds).toBe(120);
  });

  it('never clears another timer or restores the old timer over it on failure', async () => {
    let reject!: (error: Error) => void;
    storage.setItem.mockImplementationOnce(
      () =>
        new Promise((_resolve, fail) => {
          reject = fail;
        }),
    );
    const saving = persistWatchTimerAction(session.id, 'finish', 120);
    const assertion = expect(saving).rejects.toThrow('disk full');
    const replacement = { ...session, id: 'timer-B' };
    useToiletTimerSessionStore.setState({ session: replacement });
    reject(new Error('disk full'));
    await assertion;
    await persistWatchTimerAction(session.id, 'finish', 120);
    expect(useToiletTimerSessionStore.getState().session).toEqual(replacement);
  });
});
