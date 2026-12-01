import * as Clipboard from 'expo-clipboard';
import { Link2, QrCode } from 'lucide-react-native';
import { useEffect, useReducer, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { Platform, Share, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { AppButton } from '../../../src/components/AppButton';
import { AppCard } from '../../../src/components/AppCard';
import { AppTopBar } from '../../../src/components/AppTopBar';
import { PageHeader } from '../../../src/components/PageHeader';
import { Screen } from '../../../src/components/Screen';
import { useCreateFriendInviteMutation } from '../../../src/features/friends/friendQueries';
import { routes } from '../../../src/navigation/routes';
import { useForegroundFocus } from '../../../src/navigation/useForegroundFocus';
import { useAppTheme } from '../../../src/theme/themeProvider';
import { useAuthStore } from '../../../src/features/account/authStore';
import { authSessionContext } from '../../../src/api/sessionContext';

export default function FriendInviteScreen() {
  const router = useRouter();
  const ready = useAuthStore((state) => state.hasHydrated && !state.isLoading);
  const signedIn = useAuthStore((state) => Boolean(state.accessToken));
  return (
    <Screen>
      <AppTopBar fallbackHref={routes.friends} title="添加好友" />
      <PageHeader title="邀请一个好友" subtitle="对方接受邀请后，你们就能互相发提醒了。" />
      {ready && signedIn ? (
        <InviteCard key={authSessionContext.getGeneration()} />
      ) : (
        <AppButton disabled={!ready} onPress={() => router.navigate(routes.me)}>
          {ready ? '先登录，再发邀请' : '正在打开你的账号…'}
        </AppButton>
      )}
    </Screen>
  );
}

function InviteCard() {
  const { colors } = useAppTheme();
  const styles = createStyles(colors);
  const inviteMutation = useCreateFriendInviteMutation();
  const invite = inviteMutation.data;
  const createInvite = inviteMutation.mutate;
  const requested = useRef(false);
  const [feedback, setFeedback] = useState<{ text: string; failed?: boolean } | null>(null);
  const { isAppActive, isFocused } = useForegroundFocus();
  const [, refreshExpiry] = useReducer((revision: number) => revision + 1, 0);
  const expiresAt = invite ? Date.parse(invite.expiresAt) : undefined;
  const expired = expiresAt !== undefined && expiresAt <= Date.now();

  useEffect(() => {
    if (requested.current) return;
    requested.current = true;
    createInvite();
  }, [createInvite]);

  useEffect(() => {
    if (!isAppActive || !isFocused || expiresAt === undefined || expired) return;
    const timer = setTimeout(refreshExpiry, Math.max(0, expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [expired, expiresAt, isAppActive, isFocused]);

  function getLinkToSend() {
    if (invite && Date.parse(invite.expiresAt) > Date.now()) return invite.inviteUrl;
    refreshExpiry();
  }

  async function copyInvite() {
    const url = getLinkToSend();
    if (!url) return;
    try {
      if (!(await Clipboard.setStringAsync(url))) throw new Error();
      setFeedback({ text: '邀请链接已复制。' });
    } catch {
      setFeedback({ text: '没能复制。可以长按上面的链接，手动复制。', failed: true });
    }
  }

  async function shareInvite() {
    const url = getLinkToSend();
    if (!url) return;
    setFeedback(null);
    try {
      const message = '加个小提督好友吧。刚加上时，我们都看不到对方的健康记录。';
      await Share.share(Platform.OS === 'ios' ? { message, url } : { message: `${message}\n${url}` });
    } catch {
      setFeedback({ text: '暂时打不开分享面板，可以复制链接发给朋友。', failed: true });
    }
  }

  return (
    <AppCard style={styles.card}>
      <View style={styles.iconCircle}>
        <Link2 color={colors.privacy} size={26} strokeWidth={2.4} />
      </View>
      <Text style={styles.title}>
        {expired
          ? '这条邀请过期了'
          : invite
            ? '好友邀请已准备好'
            : inviteMutation.isError
              ? '这次没能生成邀请'
              : '正在生成邀请…'}
      </Text>
      {expired ? <Text style={styles.description}>生成一条新邀请，再发给朋友吧。</Text> : null}
      {invite && !expired ? (
        <>
          <Text style={styles.description}>
            让朋友扫码，或把链接发给对方。这条邀请只能用一次，
            {new Date(invite.expiresAt).toLocaleString('zh-CN', {
              month: 'long',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
            })}{' '}
            到期。
          </Text>
          <View style={styles.qrPanel}>
            <QRCode backgroundColor="#FFFFFF" color="#1F2A24" size={176} value={invite.inviteUrl} />
          </View>
          <View style={styles.privacyBox}>
            <View style={styles.privacyTitleLine}>
              <QrCode color={colors.privacy} size={18} strokeWidth={2.4} />
              <Text style={styles.privacyTitle}>刚加好友时能看到什么？</Text>
            </View>
            <Text style={styles.privacyText}>
              你们都看不到对方的健康记录，也收不到蹲会儿结束的通知。以后可以按好友单独设置。
            </Text>
          </View>
          <Text selectable style={styles.linkText}>
            {invite.inviteUrl}
          </Text>
          <View style={styles.actionRow}>
            <AppButton onPress={() => void shareInvite()} style={styles.flexButton}>
              分享邀请
            </AppButton>
            <AppButton onPress={() => void copyInvite()} style={styles.flexButton} variant="secondary">
              复制链接
            </AppButton>
          </View>
        </>
      ) : null}
      {feedback && !expired ? (
        <Text accessibilityLiveRegion="polite" style={feedback.failed ? styles.error : styles.feedback}>
          {feedback.text}
        </Text>
      ) : null}
      {inviteMutation.error ? (
        <Text style={styles.error}>
          {inviteMutation.error instanceof Error ? inviteMutation.error.message : '生成邀请失败，请稍后重试。'}
        </Text>
      ) : null}
      <AppButton
        disabled={inviteMutation.isPending}
        onPress={() => {
          setFeedback(null);
          createInvite();
        }}
        variant="secondary"
      >
        {invite ? '生成新邀请' : inviteMutation.isPending ? '生成中…' : '再试一次'}
      </AppButton>
    </AppCard>
  );
}

type ThemeColors = ReturnType<typeof useAppTheme>['colors'];

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    actionRow: { alignSelf: 'stretch', flexDirection: 'row', gap: 10 },
    card: { alignItems: 'center', gap: 12 },
    description: { color: colors.textMuted, fontSize: 14, fontWeight: '600', lineHeight: 21, textAlign: 'center' },
    error: { color: colors.danger, fontSize: 13, fontWeight: '700' },
    feedback: { color: colors.primaryPressed, fontSize: 13, fontWeight: '800' },
    flexButton: { flex: 1 },
    iconCircle: {
      alignItems: 'center',
      backgroundColor: colors.surfaceMuted,
      borderRadius: 28,
      height: 56,
      justifyContent: 'center',
      width: 56,
    },
    linkText: { color: colors.textMuted, fontSize: 12, fontWeight: '700', lineHeight: 18 },
    privacyBox: { alignSelf: 'stretch', backgroundColor: colors.primarySoft, borderRadius: 16, gap: 6, padding: 14 },
    privacyText: { color: colors.textMuted, fontSize: 13, fontWeight: '600', lineHeight: 19 },
    privacyTitle: { color: colors.text, fontSize: 14, fontWeight: '900' },
    privacyTitleLine: { alignItems: 'center', flexDirection: 'row', gap: 8 },
    qrPanel: { backgroundColor: '#FFFFFF', borderColor: colors.border, borderRadius: 20, borderWidth: 1, padding: 14 },
    title: { color: colors.text, fontSize: 20, fontWeight: '900' },
  });
}
