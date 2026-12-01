import {
  maxProfileNicknameLength,
  type AvatarConfig,
  type UpdateUserProfileRequest,
  type UserProfile,
} from '@xiaotidu/contracts';

export function getProfileUpdate(
  user: Pick<UserProfile, 'nickname' | 'avatarUrl'>,
  nicknameEdit?: string,
  avatarEdit?: AvatarConfig,
): UpdateUserProfileRequest | null {
  const patch: UpdateUserProfileRequest = {};
  if (nicknameEdit !== undefined) {
    const nickname = nicknameEdit.trim();
    if (nickname !== (user.nickname ?? '')) {
      if (!nickname || nickname.length > maxProfileNicknameLength) return null;
      patch.nickname = nickname;
    }
  }
  if (
    avatarEdit &&
    (avatarEdit.emoji !== user.avatarUrl?.emoji || avatarEdit.background !== user.avatarUrl?.background)
  ) {
    patch.avatarUrl = avatarEdit;
  }
  return Object.keys(patch).length ? patch : null;
}
