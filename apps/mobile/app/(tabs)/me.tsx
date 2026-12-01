import { useState } from 'react';
import type { Href } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import { ChevronRight, Settings, Watch } from 'lucide-react-native';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '../../src/components/AppButton';
import { AppCard } from '../../src/components/AppCard';
import { PressableScale } from '../../src/components/feedback/PressableScale';
import { PageHeader } from '../../src/components/PageHeader';
import { PageSection, PageStack } from '../../src/components/PageStack';
import { ProfileAvatar } from '../../src/components/ProfileAvatar';
import { Screen } from '../../src/components/Screen';
import { showToast } from '../../src/components/toast/AppToast';
import {
  useCurrentUserQuery,
  useDeleteAccountMutation,
  useExportAccountDataMutation,
} from '../../src/features/account/accountQueries';
import { MOCK_LOGIN_ENABLED } from '../../src/config/auth';
import { LoginSyncSheet } from '../../src/features/account/LoginSyncSheet';
import { mockUserIds, useAuthStore } from '../../src/features/account/authStore';
import { routes } from '../../src/navigation/routes';
import { useAppTheme } from '../../src/theme/themeProvider';
import { trackGrowthEvent } from '../../src/features/growth/growthEventTracker';
import { DataSyncStatusCard } from '../../src/features/sync/DataSyncStatusCard';

const accountLinks = [
  {
    description: '外观、提醒和蹲会儿相关设置',
    href: routes.settings,
    icon: Settings,
    title: '设置',
  },
  {
    description: '查看手表同步状态',
    href: routes.watch,
    icon: Watch,
    title: 'Apple Watch',
  },
] satisfies readonly {
  description: string;
  href: Href;
  icon: typeof Settings;
  title: string;
}[];

export default function MeScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const styles = createStyles(colors);
  const authIsLoading = useAuthStore((state) => state.isLoading);
  const accessToken = useAuthStore((state) => state.accessToken);
  const loginWithMockApple = useAuthStore((state) => state.loginWithMockApple);
  const logout = useAuthStore((state) => state.logout);
  const [pendingLoginUserId, setPendingLoginUserId] = useState<'apple' | (typeof mockUserIds)[number] | null>(null);
  const selectedMockUserId = useAuthStore((state) => state.selectedMockUserId);
  const deleteAccount = useDeleteAccountMutation();
  const exportAccountData = useExportAccountDataMutation();
  const { data: user, isFetching: isFetchingUser, refetch: refetchCurrentUser } = useCurrentUserQuery();
  const isLoading = authIsLoading || deleteAccount.isPending || exportAccountData.isPending || isFetchingUser;

  function handleRefresh() {
    void refetchCurrentUser();
  }

  async function handleLogin() {
    if (!pendingLoginUserId || pendingLoginUserId === 'apple' || !MOCK_LOGIN_ENABLED || isLoading) return;
    const mockUserId = pendingLoginUserId;
    setPendingLoginUserId(null);
    const signedIn = await loginWithMockApple(mockUserId);
    if (signedIn) trackGrowthEvent('login_completed', { source: 'settings' });
  }

  async function handleExportAccountData() {
    const accountData = await exportAccountData.mutateAsync().catch(() => null);
    if (!accountData) return;

    try {
      await Clipboard.setStringAsync(JSON.stringify(accountData, null, 2));
      showToast('账号数据已复制到剪贴板。', { type: 'success' });
    } catch {
      showToast('复制失败，请稍后再试。', { type: 'error' });
    }
  }

  function handleDeleteAccount() {
    Alert.alert('永久删除账号？', '云端账号、同步记录、好友关系和订阅关联数据会被永久删除，本机记录不会自动删除。', [
      { style: 'cancel', text: '取消' },
      {
        onPress: () => deleteAccount.mutate(),
        style: 'destructive',
        text: '永久删除',
      },
    ]);
  }

  return (
    <Screen>
      <PageHeader title="我的" />
      <PageStack gap="loose">
        <AppCard style={styles.profileCard}>
          <View style={styles.profileTop}>
            <ProfileAvatar avatarUrl={user?.avatarUrl} nickname={user?.nickname} size="lg" />
            <View style={styles.profileCopy}>
              <Text numberOfLines={1} style={styles.profileName}>
                {user?.nickname ?? (accessToken ? '已登录账号' : '还没登录小提督')}
              </Text>
              <Text style={styles.profileStatus}>
                {authIsLoading
                  ? '稍等，正在更新登录状态…'
                  : accessToken
                    ? '已登录'
                    : '想在别的设备看记录？登录后就能同步。'}
              </Text>
            </View>
          </View>

          {accessToken ? (
            <>
              <View style={styles.userIdBox}>
                <Text style={styles.userIdLabel}>用户 ID</Text>
                <Text numberOfLines={1} selectable style={styles.userIdValue}>
                  {user?.id ?? '还没拿到账号资料，点「刷新」再试一下。'}
                </Text>
              </View>
              <AppButton disabled={!user || isLoading} onPress={() => router.push(routes.meProfile)}>
                编辑资料
              </AppButton>
            </>
          ) : (
            <>
              <Text style={styles.loginHint}>登录前可以先看看哪些记录会同步、能留多久。要给好友看，由你另外决定。</Text>
              <AppButton disabled={isLoading} onPress={() => setPendingLoginUserId('apple')}>
                登录并查看同步说明
              </AppButton>
            </>
          )}
        </AppCard>

        <DataSyncStatusCard />

        {MOCK_LOGIN_ENABLED ? (
          <PageSection title="开发账号">
            <View style={styles.mockUsers}>
              {mockUserIds.map((mockUserId) => (
                <AppButton
                  disabled={isLoading}
                  key={mockUserId}
                  onPress={() => setPendingLoginUserId(mockUserId)}
                  style={styles.mockUserButton}
                  variant={selectedMockUserId === mockUserId && user ? 'primary' : 'secondary'}
                >
                  {mockUserId.slice(-1).toUpperCase()}
                </AppButton>
              ))}
            </View>
          </PageSection>
        ) : null}

        <PageSection title="应用与账号">
          <AppCard style={styles.linkList}>
            {accountLinks.map((item, index) => {
              const Icon = item.icon;

              return (
                <PressableScale
                  accessibilityLabel={item.title}
                  key={item.title}
                  onPress={() => router.push(item.href)}
                  style={[styles.linkRow, index < accountLinks.length - 1 ? styles.linkDivider : null]}
                >
                  <View style={styles.linkIcon}>
                    <Icon color={colors.primaryPressed} size={20} strokeWidth={2.4} />
                  </View>
                  <View style={styles.linkCopy}>
                    <Text style={styles.linkTitle}>{item.title}</Text>
                    <Text numberOfLines={1} style={styles.linkDescription}>
                      {item.description}
                    </Text>
                  </View>
                  <ChevronRight color={colors.textSubtle} size={19} strokeWidth={2.4} />
                </PressableScale>
              );
            })}
          </AppCard>
        </PageSection>

        {accessToken ? (
          <PageSection title="账号操作">
            <View style={styles.accountActions}>
              <AppButton disabled={isLoading} onPress={handleRefresh} style={styles.actionButton} variant="secondary">
                刷新
              </AppButton>
              <AppButton
                disabled={isLoading}
                onPress={() => void logout()}
                style={styles.actionButton}
                variant="secondary"
              >
                退出登录
              </AppButton>
            </View>
            <View style={styles.dangerActions}>
              <AppButton disabled={isLoading} onPress={() => void handleExportAccountData()} variant="secondary">
                导出账号数据
              </AppButton>
              <AppButton disabled={isLoading} onPress={handleDeleteAccount} variant="warning">
                永久删除账号
              </AppButton>
            </View>
          </PageSection>
        ) : null}
      </PageStack>
      <LoginSyncSheet
        visible={pendingLoginUserId !== null}
        onClose={() => setPendingLoginUserId(null)}
        source="settings"
        onMockConfirm={pendingLoginUserId && pendingLoginUserId !== 'apple' ? () => void handleLogin() : undefined}
      />
    </Screen>
  );
}

type ThemeColors = ReturnType<typeof useAppTheme>['colors'];

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    accountActions: {
      flexDirection: 'row',
      gap: 12,
    },
    actionButton: {
      flex: 1,
    },
    dangerActions: {
      gap: 12,
      marginTop: 12,
    },
    linkCopy: {
      flex: 1,
      gap: 3,
    },
    linkDescription: {
      color: colors.textMuted,
      fontSize: 13,
      fontWeight: '600',
      lineHeight: 18,
    },
    linkDivider: {
      borderBottomColor: colors.border,
      borderBottomWidth: 1,
    },
    linkIcon: {
      alignItems: 'center',
      backgroundColor: colors.primarySoft,
      borderRadius: 18,
      height: 36,
      justifyContent: 'center',
      width: 36,
    },
    linkList: {
      padding: 0,
    },
    linkRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 12,
      minHeight: 72,
      paddingHorizontal: 18,
      paddingVertical: 12,
    },
    linkTitle: {
      color: colors.text,
      fontSize: 16,
      fontWeight: '900',
      lineHeight: 21,
    },
    loginHint: {
      color: colors.textMuted,
      fontSize: 14,
      fontWeight: '600',
      lineHeight: 21,
    },
    mockUserButton: {
      flex: 1,
      minHeight: 44,
    },
    mockUsers: {
      flexDirection: 'row',
      gap: 10,
    },
    profileCard: {
      gap: 18,
    },
    profileCopy: {
      flex: 1,
      gap: 5,
    },
    profileName: {
      color: colors.text,
      fontSize: 22,
      fontWeight: '900',
      lineHeight: 29,
    },
    profileStatus: {
      color: colors.primaryPressed,
      fontSize: 14,
      fontWeight: '800',
      lineHeight: 20,
    },
    profileTop: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 14,
    },
    userIdBox: {
      backgroundColor: colors.surfaceMuted,
      borderRadius: 16,
      gap: 5,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    userIdLabel: {
      color: colors.textSubtle,
      fontSize: 12,
      fontWeight: '800',
      lineHeight: 16,
    },
    userIdValue: {
      color: colors.text,
      fontSize: 13,
      fontWeight: '700',
      lineHeight: 18,
    },
  });
}
