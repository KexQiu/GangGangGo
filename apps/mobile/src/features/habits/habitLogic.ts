import { type HabitCheckIn, type HabitKey, type HabitLevel, type BowelStatus } from './habitTypes';
import type { ToiletOutcome } from '../toilet/toiletTypes';

export const habitKeys: HabitKey[] = ['water', 'fiber', 'movement', 'bowel'];

export function getLocalDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');

  return `${year}-${month}-${day}`;
}

export function resolveHabitEditDate(requested: unknown, today: string): string | null {
  if (requested === undefined) return today;
  if (typeof requested !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(requested)) return null;
  const earliest = getLocalDateKey(addDays(new Date(`${today}T12:00:00`), -89));
  return requested >= earliest && requested <= today && getLocalDateKey(new Date(`${requested}T12:00:00`)) === requested
    ? requested
    : null;
}

export function hasBowelRecordConflict(
  bowel: BowelStatus | null | undefined,
  observations: ReadonlyArray<{ outcome?: ToiletOutcome | null }>,
): boolean {
  return bowel === 'not_today' && observations.some((observation) => observation.outcome === 'passed');
}

export function createEmptyHabitCheckIn(date = getLocalDateKey()): HabitCheckIn {
  return {
    bowel: null,
    date,
    fiber: null,
    movement: null,
    updatedAt: new Date().toISOString(),
    water: null,
  };
}

export function calculateHabitCompletion(checkIn: HabitCheckIn | null | undefined): number {
  if (!checkIn) {
    return 0;
  }

  return habitKeys.filter((key) => Boolean(checkIn[key])).length;
}

export function isHabitCheckInComplete(checkIn: HabitCheckIn | null | undefined): boolean {
  return calculateHabitCompletion(checkIn) === habitKeys.length;
}

export function getHabitStreakSummary(checkIns: HabitCheckIn[], now = new Date()) {
  const today = getLocalDateKey(now);
  const through = isHabitCheckInComplete(checkIns.find((item) => item.date === today)) ? now : addDays(now, -1);
  let streak = 0;

  for (let index = 0; index < 365; index += 1) {
    const date = getLocalDateKey(addDays(through, -index));
    const checkIn = checkIns.find((item) => item.date === date);

    if (!isHabitCheckInComplete(checkIn)) {
      break;
    }

    streak += 1;
  }

  return { days: streak, throughDate: getLocalDateKey(through) };
}

export function calculateHabitStreak(checkIns: HabitCheckIn[], now = new Date()): number {
  return getHabitStreakSummary(checkIns, now).days;
}

export function calculateRecentHabitStats(checkIns: HabitCheckIn[], days = 7, now = new Date()) {
  let fullCompletionDays = 0;
  let touchedDays = 0;
  let totalCompletedItems = 0;

  for (let index = 0; index < days; index += 1) {
    const date = getLocalDateKey(addDays(now, -index));
    const checkIn = checkIns.find((item) => item.date === date);
    const completion = calculateHabitCompletion(checkIn);

    if (completion > 0) {
      touchedDays += 1;
    }

    if (completion === habitKeys.length) {
      fullCompletionDays += 1;
    }

    totalCompletedItems += completion;
  }

  return {
    days,
    fullCompletionDays,
    touchedDays,
    totalCompletedItems,
  };
}

export function isHabitLevel(value: string | null | undefined): value is HabitLevel {
  return value === 'low' || value === 'medium' || value === 'good';
}

export function isBowelStatus(value: string | null | undefined): value is BowelStatus {
  return value === 'not_today' || isHabitLevel(value);
}

export function getHabitFeedback(checkIn: HabitCheckIn | null | undefined): string {
  const completion = calculateHabitCompletion(checkIn);

  if (completion === habitKeys.length) {
    return '今天四项都记上了。';
  }

  if (completion > 0) {
    return `今天记了 ${completion} 项。剩下的想记再补。`;
  }

  return '挑一项先开张，记个大概就行。';
}

export function getHabitPositiveFeedback(checkIn: HabitCheckIn | null | undefined, streak = 0): string {
  const completion = calculateHabitCompletion(checkIn);

  if (completion === habitKeys.length && streak > 1) {
    return `今天也记齐了，已经连续 ${streak} 天。`;
  }

  if (completion === habitKeys.length) {
    return '今天四项都记上了。';
  }

  if (completion >= 2) {
    return `今天记了 ${completion} 项，想起来可以再补。`;
  }

  if (completion === 1) {
    return '小账本开张了，第一笔记上了。';
  }

  return '今天想记哪一项？';
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}
