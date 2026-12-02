import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TrainingClock } from '../trainingClock';
import { startTrainingClockLifecycle } from '../trainingClockLifecycle';

const native = vi.hoisted(() => ({
  listener: null as null | ((state: string) => void),
  remove: vi.fn(),
  app: { currentState: 'active' },
}));
vi.mock('react-native', () => ({
  AppState: Object.assign(native.app, {
    addEventListener: (_event: string, listener: (state: string) => void) => {
      native.listener = listener;
      return { remove: native.remove };
    },
  }),
}));
beforeEach(() => {
  vi.useFakeTimers();
  native.app.currentState = 'active';
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});
it('pauses on inactive/background, ignores the time away and never auto-resumes', () => {
  let now = 0;
  const clock = new TrainingClock(
    'beginner',
    null,
    () => {},
    () => now,
  );
  clock.confirmPrompt();
  const stop = startTrainingClockLifecycle(clock, vi.fn());
  now = 2_700;
  native.listener?.('inactive');
  native.app.currentState = 'background';
  native.listener?.('background');
  now = 300_000;
  vi.advanceTimersByTime(300_000);
  native.app.currentState = 'active';
  native.listener?.('active');
  expect(clock.paused).toBe(true);
  expect(clock.elapsedSeconds).toBe(0);
  clock.resume();
  clock.confirmPrompt();
  now += 300;
  expect(clock.elapsedSeconds).toBe(0);
  stop();
  expect(clock.paused).toBe(true);
  expect(native.remove).toHaveBeenCalledOnce();
});
it('pauses immediately when a training screen starts in the background', () => {
  const clock = new TrainingClock('beginner', null, () => {});
  native.app.currentState = 'background';
  clock.confirmPrompt();
  const stop = startTrainingClockLifecycle(clock, vi.fn());
  expect(clock.paused).toBe(true);
  stop();
});
it('issues one release cue per active contraction interrupted by a stall or an inactive tick', () => {
  let now = 0;
  const clock = new TrainingClock(
    'quick',
    null,
    () => {},
    () => now,
  );
  const release = vi.fn();
  clock.confirmPrompt();
  const stop = startTrainingClockLifecycle(clock, vi.fn(), release);
  now = 3000;
  vi.advanceTimersByTime(1000);
  expect(clock.phase).toBe('contract');
  clock.confirmPrompt();
  stop.refresh();
  now += 1300;
  vi.advanceTimersByTime(1000);
  expect(release).toHaveBeenCalledOnce();
  expect(clock.paused).toBe(true);
  expect(clock.completedRepetitions).toBe(0);
  stop.refresh();
  vi.advanceTimersByTime(60_000);
  expect(release).toHaveBeenCalledOnce();
  clock.resume();
  clock.confirmPrompt();
  stop.refresh();
  now += 1000;
  vi.advanceTimersByTime(1000);
  expect(clock.phase).toBe('contract');
  clock.confirmPrompt();
  stop.refresh();
  native.app.currentState = 'background';
  now += 1300;
  vi.advanceTimersByTime(1000);
  expect(clock.paused).toBe(true);
  expect(release).toHaveBeenCalledTimes(2);
  stop();
  expect(release).toHaveBeenCalledTimes(2);
});
it('cues release once across inactive, background and screen exit, only for a contraction already prompted', () => {
  let now = 0;
  const release = vi.fn();
  const timer = new TrainingClock(
    'quick',
    null,
    () => {},
    () => now,
  );
  timer.confirmPrompt();
  const lifecycle = startTrainingClockLifecycle(timer, vi.fn(), release);
  now = 3000;
  timer.sample();
  expect(timer.phase).toBe('contract');
  native.listener?.('inactive');
  expect(release).not.toHaveBeenCalled();
  timer.resume();
  timer.confirmPrompt();
  now += 1000;
  timer.sample();
  timer.confirmPrompt();
  native.listener?.('inactive');
  native.listener?.('background');
  lifecycle();
  expect(release).toHaveBeenCalledOnce();
  expect(timer.paused).toBe(true);
  expect(timer.completedRepetitions).toBe(0);
});
it('reports a failed checkpoint and stops counting until an explicit retry', () => {
  let failing = false;
  const clock = new TrainingClock('beginner', null, () => {
    if (failing) throw new Error('disk full');
  });
  const publish = vi.fn();
  clock.confirmPrompt();
  const stop = startTrainingClockLifecycle(clock, publish);
  failing = true;
  vi.advanceTimersByTime(3000);
  expect(clock.paused).toBe(true);
  expect(publish).toHaveBeenCalledWith(expect.objectContaining({ message: 'disk full' }));
  stop();
});

it('refreshes at visible seconds, saves partial progress, and stays idle while paused or waiting for the prompt', () => {
  const persist = vi.fn();
  const clock = new TrainingClock('beginner', null, persist);
  const publish = vi.fn();
  const stop = startTrainingClockLifecycle(clock, publish);
  expect(vi.getTimerCount()).toBe(0);
  clock.confirmPrompt();
  stop.refresh();
  vi.advanceTimersByTime(999);
  expect(publish).not.toHaveBeenCalled();
  vi.advanceTimersByTime(2001);
  expect(publish).toHaveBeenCalledTimes(3);
  expect(clock.phase).toBe('contract');
  expect(vi.getTimerCount()).toBe(0);
  clock.confirmPrompt();
  stop.refresh();
  vi.advanceTimersByTime(1000);
  expect(persist.mock.lastCall?.[0]).toMatchObject({ phase: 'contract', elapsedMs: 1000 });
  vi.advanceTimersByTime(375);
  native.listener?.('inactive');
  expect(persist.mock.lastCall?.[0]).toMatchObject({ elapsedMs: 1375 });
  const callsAtPause = publish.mock.calls.length;
  vi.advanceTimersByTime(60_000);
  expect(publish).toHaveBeenCalledTimes(callsAtPause);
  clock.resume();
  clock.confirmPrompt();
  stop.refresh();
  vi.advanceTimersByTime(625);
  expect(clock.elapsedSeconds).toBe(2);
  expect(clock.remainingSeconds).toBe(3);
  vi.advanceTimersByTime(375);
  expect(clock.remainingSeconds).toBe(2);
  stop();
  expect(vi.getTimerCount()).toBe(0);
});
