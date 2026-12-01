import { useId, useLayoutEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '../../theme/themeProvider';
import { registerToastSheet, toastForHost, useToastStore, type AppToastType } from './toastStore';

export { showToast, type AppToastType } from './toastStore';

export function AppToastHost({ inSheet = false }: { inSheet?: boolean }) {
  const id = useId();
  useLayoutEffect(() => {
    if (inSheet) return registerToastSheet(id);
  }, [id, inSheet]);
  const toast = useToastStore((state) => toastForHost(state, inSheet ? id : undefined));
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  if (!toast) return null;
  const styles = createStyles(colors, toast.type);

  return (
    <View pointerEvents="box-none" style={[styles.overlay, { paddingTop: insets.top }]}>
      <View
        accessible
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        accessibilityLabel={toast.message}
        pointerEvents="none"
        style={styles.toast}
      >
        <Text style={styles.text}>{toast.message}</Text>
      </View>
    </View>
  );
}

type ThemeColors = ReturnType<typeof useAppTheme>['colors'];

function createStyles(colors: ThemeColors, type: AppToastType) {
  const tone = {
    error: {
      backgroundColor: colors.dangerSoft,
      borderColor: colors.danger,
      textColor: colors.danger,
    },
    info: {
      backgroundColor: colors.infoSoft,
      borderColor: colors.info,
      textColor: colors.info,
    },
    success: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primaryPressed,
      textColor: colors.primaryPressed,
    },
  }[type];

  return StyleSheet.create({
    overlay: {
      ...StyleSheet.absoluteFillObject,
      alignItems: 'center',
      paddingHorizontal: 20,
      zIndex: 1000,
    },
    text: {
      color: tone.textColor,
      flexShrink: 1,
      fontSize: 14,
      fontWeight: '800',
      lineHeight: 20,
      textAlign: 'center',
    },
    toast: {
      backgroundColor: tone.backgroundColor,
      borderColor: tone.borderColor,
      borderRadius: 18,
      borderWidth: 1,
      elevation: 8,
      marginTop: 8,
      maxWidth: 520,
      paddingHorizontal: 16,
      paddingVertical: 12,
      shadowColor: '#000000',
      shadowOffset: {
        height: 8,
        width: 0,
      },
      shadowOpacity: 0.16,
      shadowRadius: 18,
      width: '100%',
    },
  });
}
