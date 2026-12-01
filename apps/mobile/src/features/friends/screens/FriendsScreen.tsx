import { useRouter } from 'expo-router';
import { ChevronRight, RefreshCw, UserPlus, UsersRound } from 'lucide-react-native';
import { ActivityIndicator, Text, View } from 'react-native';

import type { FriendSummary } from '@xiaotidu/contracts';

import { AppButton } from '../../../components/AppButton';
import { AppCard } from '../../../components/AppCard';
import { PressableScale } from '../../../components/feedback/PressableScale';
import { PageHeader } from '../../../components/PageHeader';
import { PageSection, PageStack } from '../../../components/PageStack';
import { ProfileAvatar } from '../../../components/ProfileAvatar';
import { Screen } from '../../../components/Screen';
import { useCurrentUserQuery } from '../../account/accountQueries';
import { useAuthStore } from '../../account/authStore';
import { useFriendsQuery } from '../friendQueries';
import { createFriendStyles } from '../styles/friendStyles';
import { routes } from '../../../navigation/routes';
import { useForegroundFocus } from '../../../navigation/useForegroundFocus';
import { useAppTheme } from '../../../theme/themeProvider';

const pollIntervalMs = 10_000;

export default function FriendsScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const styles = createFriendStyles(colors);
  const authReady = useAuthStore((state) => state.hasHydrated && !state.isLoading);
  const signedIn = useAuthStore((state) => Boolean(state.accessToken));
  const account = useCurrentUserQuery();
  const user = authReady && signedIn ? account.data : undefined;
  const { isAppActive, isFocused } = useForegroundFocus();
  const shouldPoll = Boolean(user && isAppActive && isFocused);
  const friendsQuery = useFriendsQuery({ refetchInterval: shouldPoll ? pollIntervalMs : false });
  const friends = friendsQuery.data?.friends ?? [];
  const pendingCount = friends.reduce((total, friend) => total + friend.pendingCount, 0);
  const haveList = Boolean(user && friendsQuery.data);
  const failed = authReady && signedIn && (user ? friendsQuery.isError : account.isError);
  const loading = !authReady || (signedIn && !haveList && !failed);
  const refresh = () => void (user ? friendsQuery.refetch() : account.refetch());

  return (
    <Screen>
      <PageHeader subtitle="好友一开始看不到你的健康记录。哪些能看，你可以一个个设。" title="好友" />
      <PageStack gap="regular">
        {loading ? (
          <Text accessibilityLiveRegion="polite" style={styles.loadingText}>
            正在打开好友列表…
          </Text>
        ) : null}
        {authReady && !signedIn ? (
          <AppCard style={styles.emptyCard}>
            <UsersRound color={colors.privacy} size={28} strokeWidth={2.4} />
            <Text style={styles.emptyTitle}>先登录小提督</Text>
            <Text style={styles.emptyBody}>登录后就能加好友，选哪些记录给对方看，也能收到好友提醒。</Text>
            <AppButton onPress={() => router.push(routes.me)}>去登录</AppButton>
          </AppCard>
        ) : null}

        {haveList ? (
          <AppCard style={styles.headerCard}>
            <View style={styles.headerLine}>
              <View style={{ flex: 1 }}>
                <Text style={styles.headerText}>{friends.length}/20 位好友</Text>
                <Text style={styles.statText}>
                  {pendingCount > 0 ? `${pendingCount} 条提醒还没回` : '你可以单独设置每位好友能看的内容。'}
                </Text>
              </View>
              <View style={styles.trailing}>
                <PressableScale
                  accessibilityLabel="刷新好友"
                  accessibilityState={{ busy: friendsQuery.isFetching }}
                  disabled={friendsQuery.isFetching}
                  onPress={refresh}
                  style={styles.actionButton}
                >
                  {friendsQuery.isFetching ? (
                    <ActivityIndicator color={colors.text} />
                  ) : (
                    <RefreshCw color={colors.text} size={19} strokeWidth={2.4} />
                  )}
                </PressableScale>
                <PressableScale
                  accessibilityLabel="添加好友"
                  onPress={() => router.push(routes.friendInvite)}
                  style={styles.actionButton}
                >
                  <UserPlus color={colors.text} size={19} strokeWidth={2.4} />
                </PressableScale>
              </View>
            </View>
          </AppCard>
        ) : null}

        {haveList ? (
          <PageSection title="我的好友">
            {friends.length === 0 ? (
              <AppCard style={styles.emptyCard}>
                <UserPlus color={colors.privacy} size={28} strokeWidth={2.4} />
                <Text style={styles.emptyTitle}>还没有好友</Text>
                <Text style={styles.emptyBody}>发个邀请给朋友，对方接受后就会出现在这里。</Text>
                <AppButton onPress={() => router.push(routes.friendInvite)}>添加好友</AppButton>
              </AppCard>
            ) : (
              <View style={styles.friendList}>
                {friends.map((friend, index) => (
                  <FriendRow
                    friend={friend}
                    isLast={index === friends.length - 1}
                    key={friend.friendshipId}
                    onPress={() => router.push(routes.friendEvents(friend.friend.id))}
                  />
                ))}
              </View>
            )}
          </PageSection>
        ) : null}

        {failed ? (
          <AppCard style={styles.emptyCard}>
            <Text accessibilityLiveRegion="polite" style={styles.errorText}>
              {haveList ? '好友列表没能更新，这里先显示上次的内容。' : '这次没能打开好友列表，请检查网络后再试。'}
            </Text>
            <AppButton variant="secondary" disabled={friendsQuery.isFetching || account.isFetching} onPress={refresh}>
              再试一次
            </AppButton>
          </AppCard>
        ) : null}
      </PageStack>
    </Screen>
  );
}

function FriendRow({ friend, isLast, onPress }: { friend: FriendSummary; isLast: boolean; onPress: () => void }) {
  const { colors } = useAppTheme();
  const styles = createFriendStyles(colors);
  const name = friend.friend.nickname ?? '小提督好友';
  return (
    <PressableScale
      accessibilityLabel={`${name}，${eventPreview(friend)}`}
      onPress={onPress}
      style={[styles.friendRow, isLast ? styles.friendRowLast : null]}
    >
      <ProfileAvatar avatarUrl={friend.friend.avatarUrl} nickname={name} size="sm" />
      <View style={styles.friendCopy}>
        <View style={styles.headerTitleLine}>
          <Text numberOfLines={1} style={styles.friendName}>
            {name}
          </Text>
        </View>
        <Text numberOfLines={1} style={styles.friendPreview}>
          {eventPreview(friend)}
        </Text>
        <Text numberOfLines={1} style={styles.friendStatus}>
          {dataPreview(friend)}
        </Text>
      </View>
      <View style={styles.trailing}>
        {friend.pendingCount > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{friend.pendingCount}</Text>
          </View>
        ) : null}
        <ChevronRight color={colors.textSubtle} size={18} strokeWidth={2.4} />
      </View>
    </PressableScale>
  );
}

function eventPreview(friend: FriendSummary) {
  const event = friend.latestEvent;
  if (!event) return '还没有互动';
  if (event.kind === 'manual_nudge') return event.message;
  return event.durationSeconds === null
    ? '刚结束一次蹲会儿'
    : `刚结束蹲会儿 · ${Math.max(1, Math.round(event.durationSeconds / 60))} 分钟`;
}

function dataPreview(friend: FriendSummary) {
  const preview = friend.dataPreview;
  const parts = [
    preview.trainingRecorded === null ? null : preview.trainingRecorded ? '菊花抬已记录' : '菊花抬未记录',
    preview.habitCompletion === null ? null : `小账本 ${preview.habitCompletion}/4`,
    preview.toiletRecorded === null ? null : preview.toiletRecorded ? '蹲会儿已记' : '蹲会儿未记',
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : '这位好友还没分享今天的记录';
}
