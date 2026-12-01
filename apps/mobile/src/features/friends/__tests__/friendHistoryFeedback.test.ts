import { expect, it } from 'vitest';
import { getFriendHistoryFeedback } from '../friendHistoryFeedback';

const loaded = { items: [], status: 'success', fetchStatus: 'idle', isFetchNextPageError: false } as const;

it('shows the empty history message only after the first successful read', () => {
  expect(getFriendHistoryFeedback({ ...loaded, status: 'pending', fetchStatus: 'fetching' })?.title).toBe(
    '正在读取互动记录…',
  );
  expect(getFriendHistoryFeedback({ ...loaded, status: 'pending', fetchStatus: 'paused' })?.retry).toBe('latest');
  expect(getFriendHistoryFeedback({ ...loaded, status: 'error' })?.retry).toBe('latest');
  expect(getFriendHistoryFeedback(loaded)?.title).toBe('还没有互动');
});

it('keeps existing rows during background reads and retries only the failed operation', () => {
  const withHistory = { ...loaded, items: [{ id: 'retained' }] };
  expect(getFriendHistoryFeedback({ ...withHistory, fetchStatus: 'fetching' })).toBeNull();
  expect(getFriendHistoryFeedback({ ...withHistory, status: 'error' })).toMatchObject({
    title: '互动记录没能更新',
    retry: 'latest',
  });
  expect(getFriendHistoryFeedback({ ...withHistory, status: 'error', isFetchNextPageError: true })?.retry).toBe(
    'older',
  );
});
