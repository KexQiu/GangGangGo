import type { DailyActivitySummary } from './dataSync.js';

type Training = { completedRepetitions: number; durationSeconds: number; isCompleted: boolean };
type Habit = Record<'bowel' | 'fiber' | 'movement' | 'water', string | null>;
type Toilet = {
  bleeding: boolean | null;
  discomfort: boolean | null;
  durationSeconds: number | null;
  feeling: string | null;
  source?: string | null;
  signals?: ReadonlyArray<{ label: string }>;
  stoolColor?: string | null;
  stoolShape?: string | null;
};

export function buildDailyActivitySummary(
  date: string,
  training: readonly Training[] = [],
  habit: Habit | null = null,
  toilets: readonly Toilet[] = [],
): DailyActivitySummary {
  const durations = toilets
    .map((item) => item.durationSeconds)
    .filter((value): value is number => value !== null)
    .sort((left, right) => left - right);
  const missingDuration = toilets.length ? null : 0;
  const middle = Math.floor(durations.length / 2);
  const median =
    durations.length % 2
      ? (durations[middle] ?? 0)
      : Math.round(((durations[middle - 1] ?? 0) + (durations[middle] ?? 0)) / 2);

  return {
    date,
    habit: {
      bowel: habit?.bowel === 'not_today' ? 'not_today' : toDailyHabitLevel(habit?.bowel),
      completionCount: [habit?.water, habit?.fiber, habit?.movement, habit?.bowel].filter(Boolean).length,
      fiber: toDailyHabitLevel(habit?.fiber),
      movement: toDailyHabitLevel(habit?.movement),
      water: toDailyHabitLevel(habit?.water),
    },
    toilet: {
      attentionCount: toilets.filter(
        (item) => item.bleeding || item.discomfort || item.stoolColor === 'attention' || Boolean(item.signals?.length),
      ).length,
      colorCounts: countValues(toilets.map((item) => item.stoolColor)),
      // In the original form, “一般” was preselected and its provenance was never recorded.
      feelingCounts: countValues(
        toilets.map((item) => (!item.source && item.feeling === 'normal' ? null : item.feeling)),
      ),
      longSessionCount: durations.filter((duration) => duration >= 600).length,
      maxDurationSeconds: durations.at(-1) ?? missingDuration,
      medianDurationSeconds: durations.length ? median : missingDuration,
      sessionCount: toilets.length,
      shapeCounts: countValues(toilets.map((item) => item.stoolShape)),
      signalCounts: countValues(toilets.flatMap((item) => item.signals?.map((signal) => signal.label) ?? [])),
      totalDurationSeconds: durations.length
        ? durations.reduce((total, duration) => total + duration, 0)
        : missingDuration,
    },
    training: {
      completedRepetitions: training.reduce((total, item) => total + item.completedRepetitions, 0),
      completedSessionCount: training.filter((item) => item.isCompleted).length,
      sessionCount: training.length,
      totalDurationSeconds: training.reduce((total, item) => total + item.durationSeconds, 0),
    },
  };
}

export function toDailyHabitLevel(value: string | null | undefined): DailyActivitySummary['habit']['water'] {
  return value === 'good' || value === 'low' || value === 'medium' ? value : null;
}

function countValues(values: Array<string | null | undefined>) {
  const counts = new Map<string, number>();
  for (const value of values) if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  return Object.fromEntries(counts);
}
