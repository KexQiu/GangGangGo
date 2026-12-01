import { createStyles } from '../styles/profileStyles';
import { useNavigation, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Text, TextInput, View } from 'react-native';

import { maxProfileNicknameLength, type AvatarConfig, type UserProfile } from '@xiaotidu/contracts';
import { authSessionContext } from '../../../api/sessionContext';
import { useAuthStore } from '../authStore';
import { getProfileUpdate } from '../profileEdits';

import { AppButton } from '../../../components/AppButton';
import { AppCard } from '../../../components/AppCard';
import { AppTopBar } from '../../../components/AppTopBar';
import { PressableScale } from '../../../components/feedback/PressableScale';
import { PageStack } from '../../../components/PageStack';
import {
  getAvatarBackgroundPreset,
  getAvatarConfig,
  ProfileAvatar,
  profileAvatarBackgroundPresets,
  profileAvatarEmojiOptions,
} from '../../../components/ProfileAvatar';
import { Screen } from '../../../components/Screen';
import { useCurrentUserQuery, useUpdateProfileMutation } from '../../../features/account/accountQueries';
import { routes } from '../../../navigation/routes';
import { useAppTheme } from '../../../theme/themeProvider';

const avatarOptionsPerRow = 7;

export default function ProfileEditScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const styles = createStyles(colors);
  const hasToken = useAuthStore((state) => Boolean(state.accessToken));
  const authLoading = useAuthStore((state) => !state.hasHydrated || state.isLoading);
  const query = useCurrentUserQuery();
  const user = !authLoading && hasToken ? query.data : undefined;
  const signedOut = !authLoading && !hasToken;
  const failed = !authLoading && hasToken && query.isError;
  return (
    <Screen>
      <AppTopBar fallbackHref={routes.me} title="编辑资料" />
      <PageStack gap="regular">
        {user ? (
          <ProfileForm key={user.id} user={user} />
        ) : (
          <AppCard style={styles.emptyCard}>
            <Text accessibilityLiveRegion="polite" style={styles.emptyTitle}>
              {signedOut ? '先登录小提督' : failed ? '没能读到你的资料' : '正在读取你的资料…'}
            </Text>
            {signedOut && (
              <>
                <Text style={styles.emptyBody}>登录后才能编辑头像和昵称。</Text>
                <AppButton onPress={() => router.dismissTo(routes.me)}>回到我的</AppButton>
              </>
            )}
            {failed && (
              <AppButton disabled={query.isFetching} variant="secondary" onPress={() => void query.refetch()}>
                重新读取
              </AppButton>
            )}
          </AppCard>
        )}
      </PageStack>
    </Screen>
  );
}

function ProfileForm({ user }: { user: UserProfile }) {
  const router = useRouter();
  const navigation = useNavigation();
  const { colors, resolvedScheme } = useAppTheme();
  const styles = createStyles(colors);
  const updateProfile = useUpdateProfileMutation();
  const saving = useRef(false);
  const [nicknameEdit, setNicknameEdit] = useState<string>();
  const [avatarEdit, setAvatarEdit] = useState<AvatarConfig>();
  const [isAvatarPickerVisible, setIsAvatarPickerVisible] = useState(false);
  const nicknameDraft = nicknameEdit ?? user.nickname ?? '';
  const normalizedNickname = nicknameDraft.trim();
  const avatarDraft = avatarEdit ?? user.avatarUrl;
  const avatarDraftConfig = getAvatarConfig(avatarDraft);
  const avatarPresetRows = chunkItems(profileAvatarEmojiOptions, avatarOptionsPerRow);
  const patch = getProfileUpdate(user, nicknameEdit, avatarEdit);

  async function handleSave() {
    if (!patch || saving.current) return;
    const generation = authSessionContext.getGeneration();
    saving.current = true;
    try {
      await updateProfile.mutateAsync(patch);
      if (authSessionContext.isGenerationCurrent(generation) && navigation.isFocused()) router.dismissTo(routes.me);
    } catch {
      // The shared account Query handler reports the error; keep the draft for retry.
    } finally {
      saving.current = false;
    }
  }

  return (
    <AppCard style={styles.profileCard}>
      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>昵称</Text>
        <TextInput
          accessibilityLabel="昵称"
          autoCapitalize="none"
          autoCorrect={false}
          editable={!updateProfile.isPending}
          maxLength={maxProfileNicknameLength}
          onChangeText={setNicknameEdit}
          placeholder="输入昵称"
          placeholderTextColor={colors.textSubtle}
          selectionColor={colors.primary}
          style={styles.input}
          value={nicknameDraft}
        />
      </View>

      <View style={styles.avatarSection}>
        <Text style={styles.fieldLabel}>头像</Text>
        <View style={styles.avatarHeader}>
          <ProfileAvatar avatarUrl={avatarDraft} nickname={normalizedNickname} size="lg" />
          <AppButton
            disabled={updateProfile.isPending}
            onPress={() => setIsAvatarPickerVisible((visible) => !visible)}
            style={styles.avatarButton}
            variant="secondary"
          >
            更换头像
          </AppButton>
        </View>

        {isAvatarPickerVisible ? (
          <View style={styles.avatarPicker}>
            <View style={styles.backgroundGrid}>
              {profileAvatarBackgroundPresets.map((preset) => {
                const background = getAvatarBackgroundPreset(preset.key);
                const backgroundColor = resolvedScheme === 'dark' ? background.dark : background.light;
                const isSelected = avatarDraftConfig.background === preset.key;

                return (
                  <PressableScale
                    disabled={updateProfile.isPending}
                    accessibilityLabel={`${preset.label}背景`}
                    accessibilityState={{ selected: isSelected }}
                    key={preset.key}
                    onPress={() =>
                      setAvatarEdit({
                        ...avatarDraftConfig,
                        background: preset.key,
                      })
                    }
                    style={styles.backgroundOption}
                  >
                    <View style={[styles.backgroundSwatch, { backgroundColor }]}>
                      {isSelected ? <View style={styles.selectedDot} /> : null}
                    </View>
                  </PressableScale>
                );
              })}
            </View>

            <View style={styles.avatarGrid}>
              {avatarPresetRows.map((row, rowIndex) => (
                <View key={`avatar-row-${rowIndex}`} style={styles.avatarRow}>
                  {row.map((preset) => {
                    const isSelected = avatarDraftConfig.emoji === preset.key;
                    const optionAvatar: AvatarConfig = {
                      background: avatarDraftConfig.background,
                      emoji: preset.key,
                    };

                    return (
                      <PressableScale
                        disabled={updateProfile.isPending}
                        accessibilityLabel={`${preset.label}头像`}
                        accessibilityState={{ selected: isSelected }}
                        key={preset.key ?? 'default'}
                        onPress={() =>
                          setAvatarEdit({
                            ...avatarDraftConfig,
                            emoji: preset.key,
                          })
                        }
                        style={styles.avatarOption}
                      >
                        <ProfileAvatar avatarUrl={optionAvatar} nickname={normalizedNickname} size="xs" />
                        {isSelected ? <View style={styles.selectedDot} /> : null}
                      </PressableScale>
                    );
                  })}
                  {Array.from({ length: avatarOptionsPerRow - row.length }).map((_, placeholderIndex) => (
                    <View
                      key={`avatar-row-${rowIndex}-placeholder-${placeholderIndex}`}
                      style={styles.avatarPlaceholder}
                    />
                  ))}
                </View>
              ))}
            </View>
          </View>
        ) : null}
      </View>

      <AppButton disabled={!patch || updateProfile.isPending} onPress={() => void handleSave()}>
        {updateProfile.isPending ? '正在保存…' : '保存资料'}
      </AppButton>
    </AppCard>
  );
}

function chunkItems<T>(items: readonly T[], size: number): T[][] {
  const rows: T[][] = [];

  for (let index = 0; index < items.length; index += size) {
    rows.push(items.slice(index, index + size));
  }

  return rows;
}
