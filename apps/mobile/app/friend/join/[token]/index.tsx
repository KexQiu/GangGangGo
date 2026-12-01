import { useRef, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { UserRoundPlus } from 'lucide-react-native';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '../../../../src/components/AppButton';
import { AppCard } from '../../../../src/components/AppCard';
import { AppTopBar } from '../../../../src/components/AppTopBar';
import { PageHeader } from '../../../../src/components/PageHeader';
import { PageStack } from '../../../../src/components/PageStack';
import { ProfileAvatar } from '../../../../src/components/ProfileAvatar';
import { Screen } from '../../../../src/components/Screen';
import { useCurrentUserQuery } from '../../../../src/features/account/accountQueries';
import { LoginSyncSheet } from '../../../../src/features/account/LoginSyncSheet';
import { useAuthStore } from '../../../../src/features/account/authStore';
import {
  useAcceptFriendInviteMutation,
  useFriendInvitePreviewQuery,
  useFriendsQuery,
} from '../../../../src/features/friends/friendQueries';
import { getFriendInviteState, inviteDescriptions } from '../../../../src/features/friends/friendInviteState';
import { authSessionContext } from '../../../../src/api/sessionContext';
import { ApiClientError } from '../../../../src/api/transport';
import { routes } from '../../../../src/navigation/routes';
import { useAppTheme } from '../../../../src/theme/themeProvider';

export default function JoinFriendScreen() {
  const params = useLocalSearchParams<{ token?: string }>();
  const token = Array.isArray(params.token) ? params.token[0] : params.token;
  return <FriendInvitation key={token} token={token} />;
}

function FriendInvitation({ token }: { token?: string }) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const styles = createStyles(colors);
  const [isLoginSheetOpen, setIsLoginSheetOpen] = useState(false);
  const submitting = useRef(false);
  const authReady = useAuthStore((state) => state.hasHydrated && !state.isLoading);
  const signedIn = useAuthStore((state) => Boolean(state.accessToken));
  const userQuery = useCurrentUserQuery();
  const previewQuery = useFriendInvitePreviewQuery(token);
  const preview = previewQuery.data;
  const friendsQuery = useFriendsQuery({
    enabled: Boolean(authReady && signedIn && preview && preview.inviter.id !== userQuery.data?.id),
  });
  const acceptInvite = useAcceptFriendInviteMutation();
  const state = getFriendInviteState({
    token,
    preview,
    previewError: previewQuery.error,
    authReady,
    signedIn,
    userId: userQuery.data?.id,
    userError: userQuery.error,
    isFriend: friendsQuery.data?.friends.some((entry) => entry.friend.id === preview?.inviter.id),
    friendsError: friendsQuery.error,
  });
  const loading = state === 'loadingPreview' || state === 'loadingFriends' || state === 'loadingAccount';
  const canConfirm = state === 'accept' || state === 'login';

  function confirmInvite() {
    if (submitting.current || state !== 'accept' || !token || !preview) return;
    if (Date.parse(preview.expiresAt) <= Date.now()) {
      void previewQuery.refetch();
      return;
    }
    const generation = authSessionContext.getGeneration();
    submitting.current = true;
    acceptInvite.mutate(token, {
      onSuccess: () => {
        if (authSessionContext.isGenerationCurrent(generation)) router.replace(routes.friends);
      },
      onError: (error) => {
        if (!authSessionContext.isGenerationCurrent(generation)) return;
        // A lost reply or a concurrent acceptance can leave both cached reads out of date.
        if (error instanceof ApiClientError && [0, 404, 409].includes(error.status)) {
          void friendsQuery.refetch();
          void previewQuery.refetch();
        }
      },
      onSettled: () => {
        submitting.current = false;
      },
    });
  }

  return (
    <Screen>
      <AppTopBar fallbackHref={routes.friends} title="添加好友" />
      <PageHeader title="确认好友邀请" />
      <PageStack>
        <AppCard style={styles.card}>
          {preview ? (
            <ProfileAvatar avatarUrl={preview.inviter.avatarUrl} nickname={preview.inviter.nickname} size="lg" />
          ) : (
            <View style={styles.iconCircle}>
              <UserRoundPlus color={colors.privacy} size={28} strokeWidth={2.4} />
            </View>
          )}
          <Text style={styles.title}>{preview?.inviter.nickname ?? '好友邀请'}</Text>
          <Text accessibilityLiveRegion="polite" style={styles.description}>
            {inviteDescriptions[state]}
          </Text>
          {loading && <ActivityIndicator color={colors.primaryPressed} />}
          {canConfirm && (
            <View style={styles.privacyBox}>
              <Text style={styles.privacyTitle}>添加后，记录仍然保密</Text>
              <Text style={styles.description}>
                你们的健康记录和收工提醒默认都不分享。想分享时，各自去好友设置里打开。
              </Text>
            </View>
          )}
          {state === 'login' && <AppButton onPress={() => setIsLoginSheetOpen(true)}>先登录小提督</AppButton>}
          {state === 'accept' && (
            <>
              <AppButton disabled={acceptInvite.isPending} onPress={confirmInvite}>
                {acceptInvite.isPending ? '正在添加…' : '确认添加好友'}
              </AppButton>
              {acceptInvite.error && (
                <Text accessibilityRole="alert" style={styles.error}>
                  {acceptInvite.error instanceof ApiClientError &&
                  acceptInvite.error.status >= 400 &&
                  acceptInvite.error.status < 500
                    ? acceptInvite.error.message
                    : '刚才没能确认添加，可以再试一次。'}
                </Text>
              )}
            </>
          )}
          {state === 'retryPreview' && (
            <AppButton disabled={previewQuery.isFetching} onPress={() => void previewQuery.refetch()}>
              重新查看邀请
            </AppButton>
          )}
          {state === 'retryAccount' && (
            <AppButton disabled={userQuery.isFetching} onPress={() => void userQuery.refetch()}>
              重新读取账号
            </AppButton>
          )}
          {state === 'retryFriends' && (
            <AppButton disabled={friendsQuery.isFetching} onPress={() => void friendsQuery.refetch()}>
              重新查看好友
            </AppButton>
          )}
          {(state === 'own' || state === 'alreadyFriends' || state === 'used' || state === 'invalid') && (
            <AppButton variant="secondary" onPress={() => router.replace(routes.friends)}>
              去好友列表
            </AppButton>
          )}
        </AppCard>
      </PageStack>
      <LoginSyncSheet
        visible={isLoginSheetOpen && !signedIn}
        onClose={() => setIsLoginSheetOpen(false)}
        source="friend"
      />
    </Screen>
  );
}

type ThemeColors = ReturnType<typeof useAppTheme>['colors'];

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    card: { alignItems: 'center', gap: 12 },
    description: { color: colors.textMuted, fontSize: 14, fontWeight: '600', lineHeight: 21, textAlign: 'center' },
    error: { color: colors.danger, fontSize: 13, fontWeight: '700' },
    iconCircle: {
      alignItems: 'center',
      backgroundColor: colors.surfaceMuted,
      borderRadius: 28,
      height: 56,
      justifyContent: 'center',
      width: 56,
    },
    privacyBox: { alignSelf: 'stretch', backgroundColor: colors.surfaceMuted, borderRadius: 16, gap: 6, padding: 14 },
    privacyTitle: { color: colors.text, fontSize: 14, fontWeight: '900', textAlign: 'center' },
    title: { color: colors.text, fontSize: 20, fontWeight: '900', textAlign: 'center' },
  });
}
