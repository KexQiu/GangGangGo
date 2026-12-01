import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { getLocalDateKey } from '../features/habits/habitLogic';

/** Refresh day-based screens at local midnight and after a night away from the app. */
export function useLocalDay() {
  return useSyncExternalStore(subscribeToLocalDay, getLocalDateKey, getLocalDateKey);
}

export function subscribeToLocalDay(onChange: () => void) {
  let midnight: ReturnType<typeof setTimeout>;
  function refresh() {
    clearTimeout(midnight);
    const now = new Date();
    const nextDay = new Date(now);
    nextDay.setHours(24, 0, 0, 0);
    midnight = setTimeout(refresh, nextDay.getTime() - now.getTime());
    onChange();
  }
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') refresh();
    else clearTimeout(midnight);
  });
  if (AppState.currentState !== 'background') refresh();
  return () => {
    clearTimeout(midnight);
    subscription.remove();
  };
}
