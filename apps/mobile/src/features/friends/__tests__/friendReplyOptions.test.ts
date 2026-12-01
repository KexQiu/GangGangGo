import type { FriendEvent } from '@xiaotidu/contracts';
import { expect, it } from 'vitest';

import { getFriendReplyOptions } from '../friendReplyOptions';

const sentAt = '2026-07-01T10:00:00Z';
const nudge: Extract<FriendEvent, { kind: 'manual_nudge' }> = {
  ack: null,
  createdAt: sentAt,
  expiresAt: '2026-07-02T10:00:00Z',
  friendshipId: 'friendship',
  fromUser: { id: 'sender', nickname: null, avatarUrl: null },
  id: 'event',
  kind: 'manual_nudge',
  message: '走两步',
  nudgeType: 'move',
  occurredAt: sentAt,
  toUser: { id: 'recipient', nickname: null, avatarUrl: null },
};
const firstReply = { status: 'later', revisionCount: 0, createdAt: sentAt, updatedAt: sentAt } as const;

it('offers replies only to the recipient while the reminder is open', () => {
  const now = Date.parse(sentAt);
  expect(getFriendReplyOptions(nudge, 'recipient', now)?.statuses).toEqual(['received', 'later', 'done']);
  expect(getFriendReplyOptions(nudge, 'sender', now)).toBeNull();
  expect(getFriendReplyOptions(nudge, undefined, now)).toBeNull();
  expect(getFriendReplyOptions(nudge, 'recipient', Date.parse(nudge.expiresAt))).toBeNull();
});

it('allows changing a reply once before the earlier of 30 minutes and the reminder expiry', () => {
  const answered = { ...nudge, ack: firstReply };
  const deadline = Date.parse('2026-07-01T10:30:00Z');
  expect(getFriendReplyOptions(answered, 'recipient', deadline - 1)).toEqual({
    until: deadline,
    statuses: ['received', 'done'],
  });
  expect(getFriendReplyOptions(answered, 'recipient', deadline)).toBeNull();
  expect(
    getFriendReplyOptions({ ...answered, expiresAt: '2026-07-01T10:29:00Z' }, 'recipient', deadline - 1),
  ).toBeNull();
  expect(
    getFriendReplyOptions(
      { ...answered, ack: { ...firstReply, status: 'done', revisionCount: 1 } },
      'recipient',
      deadline - 1,
    ),
  ).toBeNull();
});
