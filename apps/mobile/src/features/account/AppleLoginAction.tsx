import * as AppleAuthentication from 'expo-apple-authentication';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '../../components/AppButton';
import { useAppTheme } from '../../theme/themeProvider';
import { trackGrowthEvent } from '../growth/growthEventTracker';
import { isAppleSignInAvailable, signInWithApple } from './appleSignIn';
import { useAuthStore } from './authStore';

export function AppleLoginAction({
  source,
  active,
  onSuccess,
}: {
  source: 'settings' | 'friend';
  active: boolean;
  onSuccess: () => void;
}) {
  const { colors, resolvedScheme } = useAppTheme();
  const [availability, setAvailability] = useState<'checking' | 'available' | 'unavailable' | 'error'>('checking');
  const [pending, setPending] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const authLoading = useAuthStore((state) => state.isLoading);
  const mounted = useRef(true);
  const submitting = useRef(false);
  const focus = useRef<AbortController | null>(null);
  const activeRef = useRef(active);
  activeRef.current = active;
  const styles = StyleSheet.create({
    button: { width: '100%', height: 54 },
    container: { gap: 8 },
    hint: { color: colors.warning, fontSize: 14, lineHeight: 21 },
    message: { color: colors.textMuted, fontSize: 14, lineHeight: 21 },
  });

  async function checkAvailability() {
    setAvailability('checking');
    try {
      const available = await isAppleSignInAvailable();
      if (mounted.current) setAvailability(available ? 'available' : 'unavailable');
    } catch {
      if (mounted.current) setAvailability('error');
    }
  }

  useEffect(() => {
    mounted.current = true;
    void checkAvailability();
    return () => {
      mounted.current = false;
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      const visit = new AbortController();
      focus.current = visit;
      return () => visit.abort();
    }, []),
  );

  async function login() {
    const visit = focus.current;
    if (submitting.current || useAuthStore.getState().isLoading || !activeRef.current || !visit || visit.signal.aborted)
      return;
    const isCurrent = () => mounted.current && activeRef.current && !visit.signal.aborted;
    submitting.current = true;
    setHint(null);
    setPending(true);
    try {
      const result = await signInWithApple(isCurrent);
      if (result === 'signed_in') {
        trackGrowthEvent('login_completed', { source });
        if (isCurrent()) onSuccess();
      } else if (result === 'unavailable' && isCurrent()) {
        setAvailability('unavailable');
      } else if (result === 'busy' && isCurrent()) {
        setHint('上一次 Apple 登录还没结束，请等一会儿再试。');
      }
    } catch {
      if (isCurrent()) setHint('Apple 登录没能完成。可以再点一次下方的按钮。');
    } finally {
      submitting.current = false;
      if (mounted.current) setPending(false);
    }
  }

  if (availability === 'checking')
    return <ActivityIndicator accessibilityLabel="检查 Apple 登录" color={colors.textMuted} />;
  if (availability === 'unavailable')
    return <Text style={styles.message}>此设备暂不支持 Apple 登录，可继续使用本地记录。</Text>;
  if (availability === 'error')
    return (
      <AppButton onPress={() => void checkAvailability()} variant="secondary">
        重试检查 Apple 登录
      </AppButton>
    );

  return (
    <View style={styles.container}>
      {hint ? (
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.hint}>
          {hint}
        </Text>
      ) : (
        <Text style={styles.message}>登录后，会按上面的说明同步你的记录。</Text>
      )}
      <View
        pointerEvents={pending || authLoading ? 'none' : 'auto'}
        accessibilityState={{ busy: pending || authLoading }}
      >
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={
            resolvedScheme === 'dark'
              ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
              : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
          }
          cornerRadius={18}
          style={styles.button}
          onPress={() => void login()}
        />
      </View>
      {pending || authLoading ? <ActivityIndicator accessibilityLabel="登录中" color={colors.textMuted} /> : null}
    </View>
  );
}
