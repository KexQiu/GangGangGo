import { Check, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  type DimensionValue,
  type StyleProp,
  type ViewStyle,
  View,
} from 'react-native';

import { useAppTheme } from '../theme/themeProvider';
import { AppToastHost } from './toast/AppToast';

type AppSheetPresentation = 'dialog' | 'sheet';

type AppSheetProps = {
  accessibilityLabel: string;
  children: ReactNode;
  closeLabel?: string;
  contentContainerStyle?: StyleProp<ViewStyle>;
  eyebrow?: string;
  footer?: ReactNode;
  maxHeight?: DimensionValue;
  onClose: () => void;
  presentation?: AppSheetPresentation;
  scroll?: boolean;
  subtitle?: string;
  title: string;
  visible: boolean;
};

/**
 * 应用内统一的模态容器。
 *
 * 负责遮罩、进出动画、标题区、关闭行为和固定页脚；业务页面只提供内容。
 */
export function AppSheet({
  accessibilityLabel,
  children,
  closeLabel = '关闭',
  contentContainerStyle,
  eyebrow,
  footer,
  maxHeight,
  onClose,
  presentation = 'sheet',
  scroll = true,
  subtitle,
  title,
  visible,
}: AppSheetProps) {
  const { colors, reduceMotion } = useAppTheme();
  const insets = useSafeAreaInsets();
  const styles = createStyles(colors);
  const [isPresented, setIsPresented] = useState(visible);
  const [panelHeight, setPanelHeight] = useState(0);
  const isPanelReady = panelHeight > 0;
  const visibleRef = useRef(visible);
  const cachedChildren = useRef<ReactNode>(children);
  const transitionProgress = useRef(new Animated.Value(reduceMotion && visible ? 1 : 0)).current;

  visibleRef.current = visible;
  if (visible) cachedChildren.current = children;

  useEffect(() => {
    if (visible && !isPresented) {
      setIsPresented(true);
      return;
    }
    if (!isPresented) return;
    function dismiss() {
      if (visibleRef.current) return;
      setIsPresented(false);
      setPanelHeight(0);
      cachedChildren.current = null;
    }
    if (reduceMotion || !isPanelReady) {
      transitionProgress.setValue(reduceMotion && visible ? 1 : 0);
      if (!visible) dismiss();
      return;
    }
    const transition = Animated.timing(transitionProgress, {
      toValue: visible ? 1 : 0,
      duration: visible && presentation === 'sheet' ? 230 : 160,
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.quad),
      useNativeDriver: true,
    });
    transition.start(({ finished }) => {
      if (finished && !visible) dismiss();
    });
    return () => transition.stop();
  }, [isPanelReady, isPresented, presentation, reduceMotion, transitionProgress, visible]);

  const content = visible ? children : cachedChildren.current;
  const hiddenTranslateY = presentation === 'sheet' ? panelHeight : 12;
  const panelOpacity = presentation === 'dialog' ? transitionProgress : isPanelReady || reduceMotion ? 1 : 0;
  const CloseIcon = closeLabel === '完成' ? Check : X;
  const panelTranslateY = transitionProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [hiddenTranslateY, 0],
  });
  const panelStyle = [
    styles.panel,
    presentation === 'sheet' ? styles.sheet : styles.dialog,
    maxHeight === undefined ? null : { maxHeight },
  ];

  return (
    <Modal animationType="none" onRequestClose={onClose} statusBarTranslucent transparent visible={isPresented}>
      <KeyboardAvoidingView
        accessibilityViewIsModal
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        onAccessibilityEscape={onClose}
        style={[styles.root, presentation === 'dialog' ? styles.dialogRoot : null]}
      >
        <Animated.View pointerEvents="none" style={[styles.backdrop, { opacity: transitionProgress }]} />
        <Pressable
          accessibilityLabel={accessibilityLabel}
          accessible={false}
          importantForAccessibility="no"
          onPress={onClose}
          style={styles.backdropPressTarget}
        />
        <Animated.View
          onLayout={(event) => setPanelHeight(event.nativeEvent.layout.height)}
          pointerEvents={visible ? 'auto' : 'none'}
          style={[
            panelStyle,
            { opacity: panelOpacity, transform: [{ translateY: reduceMotion ? 0 : panelTranslateY }] },
          ]}
        >
          {presentation === 'sheet' ? <View style={styles.handle} /> : null}
          <View style={styles.header}>
            <View style={styles.headerCopy}>
              {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
              <Text accessibilityRole="header" style={styles.title}>
                {title}
              </Text>
              {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
            </View>
            <Pressable
              accessibilityLabel={closeLabel}
              accessibilityRole="button"
              onPress={onClose}
              style={styles.closeButton}
            >
              <CloseIcon color={colors.textMuted} size={18} strokeWidth={2} />
              <Text style={styles.closeText}>{closeLabel}</Text>
            </Pressable>
          </View>

          {scroll ? (
            <ScrollView
              bounces={false}
              contentContainerStyle={[styles.scrollContent, contentContainerStyle]}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              style={styles.scroll}
            >
              {content}
            </ScrollView>
          ) : (
            <View style={[styles.staticContent, contentContainerStyle]}>{content}</View>
          )}

          {footer ? (
            <View style={[styles.footer, { paddingBottom: Math.max(24, insets.bottom + 12) }]}>{footer}</View>
          ) : null}
        </Animated.View>
        <AppToastHost inSheet />
      </KeyboardAvoidingView>
    </Modal>
  );
}

type ThemeColors = ReturnType<typeof useAppTheme>['colors'];

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(12, 21, 16, 0.48)' },
    backdropPressTarget: StyleSheet.absoluteFillObject,
    closeButton: {
      alignItems: 'center',
      backgroundColor: colors.surfaceMuted,
      borderRadius: 22,
      flexDirection: 'row',
      gap: 3,
      minHeight: 44,
      paddingHorizontal: 10,
    },
    closeText: { color: colors.textMuted, fontSize: 12, fontWeight: '800' },
    dialog: { borderRadius: 24, maxHeight: '82%', maxWidth: 360, paddingTop: 18, width: '100%' },
    dialogRoot: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
    eyebrow: { color: colors.privacy, fontSize: 12, fontWeight: '900', letterSpacing: 0.8 },
    footer: {
      flexShrink: 0,
      backgroundColor: colors.surface,
      borderTopColor: colors.border,
      borderTopWidth: StyleSheet.hairlineWidth,
      paddingBottom: 24,
      paddingHorizontal: 20,
      paddingTop: 14,
    },
    handle: {
      alignSelf: 'center',
      backgroundColor: colors.border,
      borderRadius: 99,
      height: 4,
      marginBottom: 12,
      marginTop: 10,
      width: 40,
    },
    header: { alignItems: 'flex-start', flexDirection: 'row', gap: 14, paddingBottom: 16, paddingHorizontal: 20 },
    headerCopy: { flex: 1, gap: 3 },
    panel: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderWidth: StyleSheet.hairlineWidth,
      overflow: 'hidden',
    },
    root: { flex: 1, justifyContent: 'flex-end' },
    scroll: { flexShrink: 1 },
    scrollContent: { gap: 14, paddingBottom: 32, paddingHorizontal: 20 },
    sheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '86%', width: '100%' },
    staticContent: { gap: 14, paddingBottom: 20, paddingHorizontal: 20 },
    subtitle: { color: colors.textMuted, fontSize: 13, fontWeight: '600', lineHeight: 19 },
    title: { color: colors.text, fontSize: 20, fontWeight: '900' },
  });
}
