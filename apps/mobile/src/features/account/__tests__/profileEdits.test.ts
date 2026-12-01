import { maxProfileNicknameLength, updateUserProfileRequestSchema, type AvatarConfig } from '@xiaotidu/contracts';
import { describe, expect, it } from 'vitest';
import { getProfileUpdate } from '../profileEdits';

const avatar: AvatarConfig = { background: 'sky', emoji: 'cat' };
const user = { nickname: '我的名字', avatarUrl: null };

describe('profile editor', () => {
  it('keeps the nickname limit aligned with the request contract and trims surrounding space', () => {
    const longest = '字'.repeat(maxProfileNicknameLength);
    const patch = getProfileUpdate(user, ` ${longest} `);
    expect(patch).toEqual({ nickname: longest });
    expect(updateUserProfileRequestSchema.safeParse(patch).success).toBe(true);
    expect(getProfileUpdate(user, longest + '字')).toBeNull();
    expect(updateUserProfileRequestSchema.safeParse({ nickname: longest + '字' }).success).toBe(false);
    expect(getProfileUpdate(user, '  ')).toBeNull();
  });

  it('only sends edited fields when the other field changes during a refresh', () => {
    expect(getProfileUpdate({ ...user, avatarUrl: avatar }, '新名字')).toEqual({ nickname: '新名字' });
    expect(getProfileUpdate({ ...user, nickname: null }, undefined, avatar)).toEqual({ avatarUrl: avatar });
    expect(getProfileUpdate({ ...user, avatarUrl: avatar }, ' 我的名字 ', { ...avatar })).toBeNull();
  });
});
