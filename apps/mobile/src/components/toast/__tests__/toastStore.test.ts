import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { registerToastSheet, showToast, toastForHost, useToastStore } from '../toastStore';

const messageAt = (id?: string) => toastForHost(useToastStore.getState(), id)?.message;

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
  useToastStore.setState({ sheets: [], toast: null });
});

it('displays feedback on the frontmost native sheet and preserves the remaining time when it closes', () => {
  const close = registerToastSheet('privacy');
  showToast('这次没能保存。', { type: 'error' });
  expect(messageAt()).toBeUndefined();
  expect(messageAt('privacy')).toBe('这次没能保存。');
  vi.advanceTimersByTime(2000);
  close();
  expect(messageAt()).toBe('这次没能保存。');
  vi.advanceTimersByTime(1000);
  expect(messageAt()).toBeUndefined();
});

it('keeps a newer sheet and a newer message visible when an older one goes away', () => {
  const closeOlder = registerToastSheet('data');
  const closeNewer = registerToastSheet('detail');
  showToast('正在读取');
  vi.advanceTimersByTime(2500);
  showToast('再试一次', { durationMs: 5000 });
  closeOlder();
  vi.advanceTimersByTime(500);
  expect(messageAt('detail')).toBe('再试一次');
  expect(messageAt('data')).toBeUndefined();
  closeNewer();
  expect(messageAt()).toBe('再试一次');
  vi.advanceTimersByTime(4500);
  expect(messageAt()).toBeUndefined();
});
