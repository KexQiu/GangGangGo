import type { AppIconProps } from '../../../components/icons/iconTypes';
import { Check, Circle, CircleCheck, CircleMinus, Frown, Meh, Smile } from 'lucide-react-native';
import { type ComponentType, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, Text, type TextStyle, View } from 'react-native';

import { getHabitLevelStandard, habitStandards } from '../habitStandards';
import { clamp, getLevelTone, type HabitLevelOption } from '../habitPresentation';
import type { HabitKey, HabitLevel, HabitRecordLevel } from '../habitTypes';
import { useAppTheme } from '../../../theme/themeProvider';
import { createStyles } from '../styles/habitsStyles';

const levelOrder: HabitLevel[] = ['low', 'medium', 'good'];

export const habitLevelOptions: Record<HabitKey, HabitLevelOption[]> = {
  bowel: createHabitLevelOptions('bowel'),
  fiber: createHabitLevelOptions('fiber'),
  movement: createHabitLevelOptions('movement'),
  water: createHabitLevelOptions('water'),
};

const levelIcons: Record<HabitRecordLevel, ComponentType<AppIconProps>> = {
  good: Smile,
  low: Frown,
  medium: Meh,
  not_today: CircleMinus,
};

function createHabitLevelOptions(key: HabitKey): HabitLevelOption[] {
  return levelOrder.map((level) => ({
    label: habitStandards[key].levels[level].label,
    level,
  }));
}

type HabitLevelSliderProps = {
  habitKey: HabitKey;
  level: HabitLevel | null;
  onChange: (level: HabitLevel) => void;
  options: HabitLevelOption[];
  title: string;
};

export function HabitLevelSlider({ habitKey, level, onChange, options, title }: HabitLevelSliderProps) {
  const { colors, reduceMotion } = useAppTheme();
  const styles = createStyles(colors);
  const [trackWidth, setTrackWidth] = useState(0);
  const index = level ? levelOrder.indexOf(level) : 0;
  const position = useRef(new Animated.Value(index)).current;
  const segmentWidth = trackWidth > 0 ? trackWidth / levelOrder.length : 0;
  const activeTone = level ? getLevelTone(colors, level, habitKey) : null;
  const horizontalPadding = 4;
  const thumbWidth = segmentWidth > 0 ? Math.max(segmentWidth - horizontalPadding * 2, 0) : 0;
  const maxTranslateX = trackWidth > 0 ? trackWidth - horizontalPadding * 2 - thumbWidth : 0;

  const latest = useRef({ index, level, onChange, segmentWidth });
  latest.current = { index, level, onChange, segmentWidth };

  useEffect(() => {
    if (reduceMotion) {
      position.setValue(index);
      return;
    }
    const animation = Animated.spring(position, {
      friction: 8,
      tension: 160,
      toValue: index,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [index, position, reduceMotion]);

  const panResponder = useMemo(() => {
    let startIndex = 0;
    const draggedIndex = (dx: number) =>
      clamp(startIndex + dx / Math.max(1, latest.current.segmentWidth), 0, levelOrder.length - 1);
    const restoreSelection = () => position.setValue(latest.current.index);
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, { dx, dy }) =>
        latest.current.level !== null && Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy),
      onPanResponderGrant: () => {
        startIndex = latest.current.index;
        position.stopAnimation();
      },
      onPanResponderMove: (_, { dx }) => position.setValue(draggedIndex(dx)),
      onPanResponderRelease: (_, { dx }) => {
        const next = levelOrder[Math.round(draggedIndex(dx))];
        restoreSelection();
        if (next !== latest.current.level) latest.current.onChange(next);
      },
      onPanResponderTerminate: restoreSelection,
    });
  }, [position]);

  return (
    <View>
      <View
        style={styles.sliderTrack}
        onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
        {...panResponder.panHandlers}
      >
        {trackWidth > 0 && activeTone ? (
          <Animated.View
            style={[
              styles.sliderThumb,
              {
                backgroundColor: activeTone.softColor,
                borderColor: activeTone.color,
                width: thumbWidth,
                transform: [
                  {
                    translateX: position.interpolate({
                      inputRange: [0, levelOrder.length - 1],
                      outputRange: [0, maxTranslateX],
                    }),
                  },
                ],
              },
            ]}
          />
        ) : null}

        {options.map((option) => {
          const selected = option.level === level;
          const OptionIcon = habitKey === 'bowel' ? levelIcons[option.level] : selected ? CircleCheck : Circle;
          const tone = getLevelTone(colors, option.level, habitKey);

          return (
            <Pressable
              accessibilityLabel={`${title}：${option.label}`}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              key={option.level}
              onPress={() => {
                if (!selected) onChange(option.level);
              }}
              style={styles.sliderStep}
            >
              <OptionIcon color={selected ? tone.color : colors.textSubtle} size={15} strokeWidth={2.5} />
              <Text style={[styles.sliderStepText, selected && ({ color: tone.color } as TextStyle)]}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

type SelectedStandardNoteProps = {
  isToday: boolean;
  habitKey: HabitKey;
  level: HabitRecordLevel;
};

export function SelectedStandardNote({ habitKey, level, isToday }: SelectedStandardNoteProps) {
  const { colors } = useAppTheme();
  const styles = createStyles(colors);
  const tone = getLevelTone(colors, level, habitKey);
  const standard = getHabitLevelStandard(habitKey, level, isToday);

  return (
    <View style={[styles.selectedStandardNote, { backgroundColor: tone.softColor }]}>
      <Text style={[styles.selectedStandardLabel, { color: tone.color }]}>{standard.label}</Text>
      <Text style={styles.selectedStandardText}>{standard.description}</Text>
    </View>
  );
}

type AnimatedLevelIconProps = {
  habitKey: HabitKey;
  label: string;
  level: HabitRecordLevel;
};

export function AnimatedLevelIcon({ habitKey, label, level }: AnimatedLevelIconProps) {
  const { colors, reduceMotion } = useAppTheme();
  const styles = createStyles(colors);
  const progress = useRef(new Animated.Value(1)).current;
  const tone = getLevelTone(colors, level, habitKey);
  const Icon = habitKey === 'bowel' ? levelIcons[level] : Check;

  useEffect(() => {
    if (reduceMotion) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0.85);
    const animation = Animated.spring(progress, {
      friction: 6,
      tension: 180,
      toValue: 1,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [level, progress, reduceMotion]);

  return (
    <Animated.View
      accessibilityLabel={label}
      style={[
        styles.headerStateIcon,
        {
          backgroundColor: tone.softColor,
          opacity: progress,
          transform: [{ scale: progress }],
        },
      ]}
    >
      <Icon color={tone.color} size={17} strokeWidth={2.5} />
    </Animated.View>
  );
}
