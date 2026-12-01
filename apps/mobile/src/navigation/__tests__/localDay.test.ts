import { afterEach, expect, it, vi } from 'vitest';
import { getLocalDateKey } from '../../features/habits/habitLogic';
import { subscribeToLocalDay } from '../useLocalDay';

const app = vi.hoisted(() => ({ change: (_state: string) => {}, remove: vi.fn() }));
vi.mock('react-native', () => ({
  AppState: {
    currentState: 'active',
    addEventListener: (_name: string, handler: typeof app.change) => {
      app.change = handler;
      return { remove: app.remove };
    },
  },
}));
afterEach(() => vi.useRealTimers());

it('rolls over at midnight and catches up after several days in the background', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 59));
  const days: string[] = [];
  const stop = subscribeToLocalDay(() => days.push(getLocalDateKey()));
  vi.advanceTimersByTime(1000);
  expect(days).toEqual(['2026-12-31', '2027-01-01']);

  app.change('background');
  vi.setSystemTime(new Date(2027, 0, 4, 23, 59, 59));
  app.change('active');
  vi.advanceTimersByTime(1000);
  expect(days.slice(-2)).toEqual(['2027-01-04', '2027-01-05']);
  stop();
  expect(vi.getTimerCount()).toBe(0);
  expect(app.remove).toHaveBeenCalledOnce();
});
