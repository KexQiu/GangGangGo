import { Check } from 'lucide-react-native';
import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, useAnimatedValue, type StyleProp, type ViewStyle } from 'react-native';

import { useAppTheme } from '../../theme/themeProvider';

type AnimatedCheckBadgeProps = {
  active: boolean;
  size?: number;
  style?: StyleProp<ViewStyle>;
};

export function AnimatedCheckBadge({ active, size = 18, style }: AnimatedCheckBadgeProps) {
  const { colors, reduceMotion } = useAppTheme();
  const progress = useAnimatedValue(active ? 1 : 0);
  const previous = useRef(active);

  useEffect(() => {
    const changed = previous.current !== active;
    previous.current = active;
    if (!changed || reduceMotion) {
      progress.setValue(active ? 1 : 0);
      return;
    }
    const animation = Animated.spring(progress, {
      friction: 8,
      overshootClamping: true,
      tension: 180,
      toValue: active ? 1 : 0,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [active, progress, reduceMotion]);

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[
        styles.badge,
        style,
        {
          opacity: progress,
          transform: [
            {
              scale: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [0.35, 1],
              }),
            },
          ],
        },
      ]}
    >
      <Check color={colors.primaryPressed} size={size} strokeWidth={2.8} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
