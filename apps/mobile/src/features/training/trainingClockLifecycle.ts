import { AppState } from 'react-native';
import type { TrainingClock } from './trainingClock';

export function startTrainingClockLifecycle(clock: TrainingClock, publish: (error?: unknown) => void) {
  let tick: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;
  function schedule() {
    clearTimeout(tick);
    const delay = clock.nextTickDelay;
    if (disposed || delay === null) return;
    tick = setTimeout(() => {
      if (AppState.currentState !== 'active') {
        pause();
        return;
      }
      try {
        clock.sample();
        publish(null);
      } catch (error) {
        publish(error);
      }
      schedule();
    }, delay);
  }
  function pause() {
    clearTimeout(tick);
    if (clock.paused) return;
    try {
      clock.pause();
      publish(null);
    } catch (error) {
      publish(error);
    }
  }
  if (AppState.currentState !== 'active') pause();
  const subscription = AppState.addEventListener('change', (state) => {
    if (state !== 'active') pause();
  });
  schedule();
  return Object.assign(
    () => {
      disposed = true;
      subscription.remove();
      pause();
    },
    { refresh: schedule },
  );
}
