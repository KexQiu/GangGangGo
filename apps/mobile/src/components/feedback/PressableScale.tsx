import { type PropsWithChildren, useRef } from 'react';
import {
  Animated,
  Pressable,
  type AccessibilityRole,
  type AccessibilityState,
  type GestureResponderEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useAppTheme } from '../../theme/themeProvider';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type PressableScaleProps = PropsWithChildren<{
  accessibilityHint?: string;
  accessibilityLabel?: string;
  accessibilityRole?: AccessibilityRole;
  accessibilityState?: AccessibilityState;
  disabled?: boolean;
  onPress?: (event: GestureResponderEvent) => void;
  scaleTo?: number;
  style?: StyleProp<ViewStyle>;
}>;

export function PressableScale({
  accessibilityHint,
  accessibilityLabel,
  accessibilityRole = 'button',
  accessibilityState,
  children,
  disabled = false,
  onPress,
  scaleTo = 0.98,
  style,
}: PressableScaleProps) {
  const { reduceMotion } = useAppTheme();
  const press = useRef(new Animated.Value(0)).current;

  function animate(toValue: number) {
    if (reduceMotion) {
      press.setValue(toValue);
      return;
    }
    Animated.spring(press, {
      friction: 9,
      tension: 180,
      toValue,
      useNativeDriver: true,
    }).start();
  }

  return (
    <AnimatedPressable
      accessibilityHint={accessibilityHint}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={accessibilityRole}
      accessibilityState={{ ...accessibilityState, disabled: disabled || accessibilityState?.disabled }}
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => animate(1)}
      onPressOut={() => animate(0)}
      style={[
        style,
        reduceMotion
          ? { opacity: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.8] }) }
          : { transform: [{ scale: press.interpolate({ inputRange: [0, 1], outputRange: [1, scaleTo] }) }] },
      ]}
    >
      {children}
    </AnimatedPressable>
  );
}
