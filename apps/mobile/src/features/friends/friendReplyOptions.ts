import type { FriendEvent, FriendNudgeAckStatus } from '@xiaotidu/contracts';

const statuses: FriendNudgeAckStatus[] = ['received', 'later', 'done'];
const revisionWindowMs = 30 * 60_000;

export function getFriendReplyOptions(event: FriendEvent, currentUserId: string | undefined, now = Date.now()) {
  if (event.kind !== 'manual_nudge' || event.toUser.id !== currentUserId) return null;
  const { ack } = event;
  if (ack?.revisionCount === 1) return null;
  const expiry = Date.parse(event.expiresAt);
  const until = ack ? Math.min(expiry, Date.parse(ack.createdAt) + revisionWindowMs) : expiry;
  if (until <= now) return null;
  return { until, statuses: ack ? statuses.filter((status) => status !== ack.status) : statuses };
}
