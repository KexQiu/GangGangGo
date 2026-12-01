import type { NotificationResponse } from 'expo-notifications';
import { beforeEach, expect, it, vi } from 'vitest';

import { subscribeToFriendNotificationResponses } from '../friendNotificationNavigation';

const native = vi.hoisted(() => ({
  latest: null as NotificationResponse | null,
  listener: null as ((response: NotificationResponse) => void) | null,
}));
vi.mock('expo-notifications', () => {
  const clear = () => {
    native.latest = null;
  };
  return {
    DEFAULT_ACTION_IDENTIFIER: 'default',
    addNotificationResponseReceivedListener(listener: (response: NotificationResponse) => void) {
      native.listener = listener;
      return {
        remove() {
          native.listener = null;
        },
      };
    },
    getLastNotificationResponse: () => native.latest,
    clearLastNotificationResponse: clear,
  };
});

function tap(identifier: string, kind = 'friend-nudge', actionIdentifier = 'default'): NotificationResponse {
  return {
    actionIdentifier,
    notification: {
      date: 1,
      request: {
        identifier,
        trigger: null,
        content: {
          title: null,
          body: null,
          subtitle: null,
          data: { kind, friendUserId: identifier },
          sound: null,
          categoryIdentifier: null,
        },
      },
    },
  };
}

beforeEach(() => {
  native.latest = null;
  native.listener = null;
});

it('opens a live tap once even when navigation is later reattached', async () => {
  const open = vi.fn();
  const stop = subscribeToFriendNotificationResponses(open);
  await Promise.resolve();
  native.latest = tap('live');
  native.listener!(native.latest);
  expect(open.mock.calls).toEqual([['live']]);
  stop();
  const stopAgain = subscribeToFriendNotificationResponses(open);
  await Promise.resolve();
  expect(open.mock.calls).toEqual([['live']]);
  stopAgain();
});

it('opens a tap from cold start once across a repeated native delivery', async () => {
  const open = vi.fn();
  const first = tap('cold');
  native.latest = first;
  const stop = subscribeToFriendNotificationResponses(open);
  await Promise.resolve();
  native.listener!(first);
  expect(open.mock.calls).toEqual([['cold']]);
  expect(native.latest).toBeNull();
  stop();
});

it('leaves unrelated responses and a newer native response available', async () => {
  const open = vi.fn();
  const unrelated = tap('training', 'kegel');
  native.latest = unrelated;
  const stop = subscribeToFriendNotificationResponses(open);
  await Promise.resolve();
  expect(native.latest).toBe(unrelated);
  expect(open).not.toHaveBeenCalled();
  const newer = tap('newer');
  native.latest = newer;
  native.listener!(tap('older'));
  expect(native.latest).toBe(newer);
  native.listener!(newer);
  expect(native.latest).toBeNull();
  expect(open.mock.calls).toEqual([['older'], ['newer']]);
  stop();
});

it('ignores non-opening actions and leaves a cold-start tap for the next active subscription', async () => {
  const open = vi.fn();
  const cold = tap('deferred');
  native.latest = cold;
  const stop = subscribeToFriendNotificationResponses(open);
  stop();
  await Promise.resolve();
  expect(native.latest).toBe(cold);
  expect(open).not.toHaveBeenCalled();
  const stopAgain = subscribeToFriendNotificationResponses(open);
  await Promise.resolve();
  const dismissed = tap('other', 'friend-nudge', 'dismiss');
  native.latest = dismissed;
  native.listener!(dismissed);
  expect(native.latest).toBe(dismissed);
  expect(open.mock.calls).toEqual([['deferred']]);
  stopAgain();
});
