import { useEffect, useMemo, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import { useAppTheme } from '../../theme/themeProvider';

type SuccessBurstProps = {
  playKey: number;
  size?: number;
};

const burstItems = [
  { angle: -90, distance: 34 },
  { angle: -35, distance: 39 },
  { angle: 15, distance: 32 },
  { angle: 70, distance: 38 },
  { angle: 130, distance: 34 },
  { angle: 205, distance: 36 },
];

export function SuccessBurst({ playKey, size = 120 }: SuccessBurstProps) {
  const { colors, reduceMotion } = useAppTheme();
  const progress = useRef(new Animated.Value(0)).current;
  const played = useRef(0);
  const items = useMemo(
    () =>
      burstItems.map((item) => {
        const radians = (item.angle * Math.PI) / 180;
        return {
          ...item,
          x: Math.cos(radians) * item.distance,
          y: Math.sin(radians) * item.distance,
        };
      }),
    [],
  );

  useEffect(() => {
    if (playKey <= played.current) return;
    played.current = playKey;
    if (reduceMotion) return;

    progress.setValue(0);
    const animation = Animated.timing(progress, {
      duration: 440,
      toValue: 1,
      useNativeDriver: true,
    });
    animation.start();
    return () => {
      animation.stop();
      progress.setValue(0);
    };
  }, [playKey, progress, reduceMotion]);

  if (reduceMotion || !playKey) return null;

  return (
    <View pointerEvents="none" style={[styles.container, { height: size, width: size }]}>
      {items.map((item, index) => (
        <Animated.View
          key={`${item.angle}-${index}`}
          style={[
            styles.dot,
            {
              backgroundColor: colors.primary,
              opacity: progress.interpolate({
                inputRange: [0, 0.18, 1],
                outputRange: [0, 1, 0],
              }),
              transform: [
                {
                  translateX: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, item.x],
                  }),
                },
                {
                  translateY: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, item.y],
                  }),
                },
                {
                  scale: progress.interpolate({
                    inputRange: [0, 0.2, 1],
                    outputRange: [0.3, 1, 0.6],
                  }),
                },
              ],
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'absolute',
  },
  dot: {
    borderRadius: 999,
    height: 8,
    position: 'absolute',
    width: 8,
  },
});
