import type { FriendInvitePreviewResponse } from '@xiaotidu/contracts';

import { ApiClientError } from '../../api/transport';

type InviteContext = {
  token?: string;
  preview?: FriendInvitePreviewResponse;
  previewError: unknown;
  authReady: boolean;
  signedIn: boolean;
  userId?: string;
  userError: unknown;
  isFriend?: boolean;
  friendsError: unknown;
};

export function getFriendInviteState(input: InviteContext, now = Date.now()) {
  const { preview, previewError, userId } = input;
  if (!input.token) return 'invalid';
  if (preview && input.authReady && input.signedIn && userId) {
    if (preview.inviter.id === userId) return 'own';
    if (input.isFriend) return 'alreadyFriends';
  }
  if (previewError instanceof ApiClientError) {
    if (previewError.status === 409) return 'used';
    if (previewError.status === 400 || previewError.status === 404) return 'invalid';
  }
  if (preview && Date.parse(preview.expiresAt) <= now) return 'invalid';
  if (previewError) return 'retryPreview';
  if (!preview) return 'loadingPreview';
  if (!input.authReady) return 'loadingAccount';
  if (!input.signedIn) return 'login';
  if (!userId) return input.userError ? 'retryAccount' : 'loadingAccount';
  if (input.isFriend === undefined) return input.friendsError ? 'retryFriends' : 'loadingFriends';
  return 'accept';
}

export const inviteDescriptions: Record<ReturnType<typeof getFriendInviteState>, string> = {
  invalid: '这条邀请链接已经不能用了，可以请对方再发一条。',
  used: '这条邀请已经用过了。可以去好友列表里看看。',
  own: '这是你发出的邀请。把链接发给想添加的朋友吧。',
  alreadyFriends: '你们已经是好友了。',
  retryPreview: '暂时没能读到这条邀请，可以再试一次。',
  loadingPreview: '正在查看这条邀请…',
  loadingAccount: '正在确认你的登录状态…',
  loadingFriends: '正在查看你们是否已经是好友…',
  retryAccount: '没能读到你的账号信息，可以重新读取。',
  retryFriends: '没能读到好友列表，可以重新查看。',
  login: '想接受这条邀请，先登录小提督。登录后可以在这里确认。',
  accept: '邀请你成为小提督好友。',
};
