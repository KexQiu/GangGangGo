import { expect, it } from 'vitest';

import { ApiClientError } from '../../../api/transport';
import { getFriendInviteState } from '../friendInviteState';

const now = Date.UTC(2026, 8, 28);
const preview = {
  inviter: { id: 'A', nickname: '阿清', avatarUrl: null },
  expiresAt: new Date(now + 60_000).toISOString(),
};
const guest = {
  token: 'invite',
  authReady: true,
  signedIn: false,
  previewError: null,
  userError: null,
  friendsError: null,
};
const member = { ...guest, preview, signedIn: true, userId: 'B' };
const offline = new ApiClientError(0, 'network_error', '网络连接失败。');
const used = new ApiClientError(409, 'conflict', '这条邀请已经被使用过了。');

it('keeps an unread, unreachable, used, or expired invite distinct', () => {
  expect(getFriendInviteState(guest, now)).toBe('loadingPreview');
  expect(getFriendInviteState({ ...guest, previewError: offline }, now)).toBe('retryPreview');
  expect(getFriendInviteState({ ...guest, previewError: used }, now)).toBe('used');
  expect(getFriendInviteState({ ...guest, previewError: new ApiClientError(404, 'not_found', '') }, now)).toBe(
    'invalid',
  );
  expect(getFriendInviteState({ ...guest, preview }, now + 60_000)).toBe('invalid');
});

it('waits for login restoration and friendship verification before allowing confirmation', () => {
  expect(getFriendInviteState({ ...guest, preview, authReady: false }, now)).toBe('loadingAccount');
  expect(getFriendInviteState({ ...guest, preview }, now)).toBe('login');
  expect(getFriendInviteState({ ...member, userId: undefined, userError: offline }, now)).toBe('retryAccount');
  expect(getFriendInviteState(member, now)).toBe('loadingFriends');
  expect(getFriendInviteState({ ...member, friendsError: offline }, now)).toBe('retryFriends');
  expect(getFriendInviteState({ ...member, isFriend: false }, now)).toBe('accept');
});

it('recognizes your own link and a confirmed friendship after a lost acceptance response', () => {
  expect(getFriendInviteState({ ...member, userId: 'A' }, now)).toBe('own');
  expect(getFriendInviteState({ ...member, isFriend: true, previewError: used }, now)).toBe('alreadyFriends');
  expect(getFriendInviteState({ ...member, isFriend: false, previewError: used }, now)).toBe('used');
  expect(getFriendInviteState({ ...guest, preview, isFriend: true }, now)).toBe('login');
});
