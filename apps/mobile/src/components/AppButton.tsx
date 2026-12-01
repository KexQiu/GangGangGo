import { type PropsWithChildren } from 'react';
import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';

import { useAppTheme } from '../theme/themeProvider';

type AppButtonProps = PropsWithChildren<{
  accessibilityHint?: string;
  accessibilityLabel?: string;
  disabled?: boolean;
  selected?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  variant?: 'primary' | 'secondary' | 'warning';
}>;

export function AppButton({
  accessibilityHint,
  accessibilityLabel,
  children,
  disabled = false,
  selected,
  onPress,
  style,
  variant = 'primary',
}: AppButtonProps) {
  const { colors, reduceMotion } = useAppTheme();
  const styles = createStyles(colors, variant);
  const label = accessibilityLabel ?? (typeof children === 'string' ? children : undefined);

  return (
    <Pressable
      accessibilityHint={accessibilityHint}
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
        pressed && !disabled && !reduceMotion && styles.scaled,
        style,
      ]}
    >
      <Text style={[styles.text, disabled && styles.disabledText]}>{children}</Text>
    </Pressable>
  );
}

type ThemeColors = ReturnType<typeof useAppTheme>['colors'];

function createStyles(colors: ThemeColors, variant: NonNullable<AppButtonProps['variant']>) {
  const variants = {
    primary: {
      backgroundColor: colors.primary,
      color: colors.primaryForeground,
      pressedColor: colors.primaryPressed,
    },
    secondary: {
      backgroundColor: colors.surface,
      color: colors.text,
      pressedColor: colors.surfaceMuted,
    },
    warning: {
      backgroundColor: colors.warningSoft,
      color: colors.text,
      pressedColor: colors.warningSoft,
    },
  };
  const active = variants[variant];

  return StyleSheet.create({
    button: {
      alignItems: 'center',
      backgroundColor: active.backgroundColor,
      borderColor: variant === 'secondary' ? colors.border : 'transparent',
      borderRadius: 18,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 54,
      paddingHorizontal: 18,
      paddingVertical: 12,
    },
    pressed: {
      backgroundColor: active.pressedColor,
      opacity: 0.9,
    },
    scaled: {
      transform: [{ scale: 0.99 }],
    },
    disabled: {
      backgroundColor: colors.surfaceMuted,
      borderColor: colors.border,
    },
    disabledText: { color: colors.textMuted },
    text: {
      color: active.color,
      textAlign: 'center',
      fontSize: 16,
      fontWeight: '800',
    },
  });
}
