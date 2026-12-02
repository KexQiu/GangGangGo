import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { authSessionContext } from '../../../api/sessionContext';
import { runMigrations } from '../../../storage/migrations';
import { listHabitCheckInsPage, saveHabitLevel } from '../../../storage/repositories/habitRepository';
import { insertToiletSession } from '../../../storage/repositories/toiletRepository';
import { getDailyDataDetails } from '../../data/dailyData';
import {
  calculateHabitCompletion,
  calculateHabitStreak,
  calculateRecentHabitStats,
  getHabitStreakSummary,
  hasBowelRecordConflict,
  resolveHabitEditDate,
} from '../habitLogic';
import { getHabitLevelStandard } from '../habitStandards';

const mocks = vi.hoisted(() => ({ db: vi.fn() }));
vi.mock('../../../storage/db', () => ({ initializeDatabase: mocks.db }));

let database: DatabaseSync;
const date = '2026-09-29';

beforeEach(async () => {
  const generation = authSessionContext.beginTransition();
  database = new DatabaseSync(':memory:');
  const adapter = {
    execAsync: async (sql: string) => database.exec(sql),
    runAsync: async (sql: string, params: Record<string, SQLInputValue> = {}) => database.prepare(sql).run(params),
    getFirstAsync: async (sql: string, params: Record<string, SQLInputValue> = {}) =>
      database.prepare(sql).get(params) ?? null,
    getAllAsync: async (sql: string, params: Record<string, SQLInputValue> = {}) => database.prepare(sql).all(params),
    withTransactionAsync: async (operation: () => Promise<void>) => {
      database.exec('BEGIN');
      try {
        await operation();
        database.exec('COMMIT');
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },
  } as unknown as SQLiteDatabase;
  mocks.db.mockResolvedValue(adapter);
  await runMigrations(adapter);
  authSessionContext.completeAnonymousTransition(generation);
});
afterEach(() => database.close());

describe('habit recording with no bowel movement', () => {
  it('counts local calendar days once across the spring and autumn clock changes', () => {
    vi.stubEnv('TZ', 'America/New_York');
    try {
      for (const [today, yesterday, time] of [
        ['2026-03-09', '2026-03-08', '00:15'],
        ['2026-11-01', '2026-10-31', '23:45'],
      ]) {
        const full = { water: 'good', fiber: 'good', movement: 'good', bowel: 'not_today', updatedAt: '' } as const;
        const now = new Date(`${today}T${time}:00`);
        const checkIns = [
          { ...full, date: today },
          { ...full, date: yesterday },
        ];
        expect(calculateHabitStreak(checkIns, now)).toBe(2);
        expect(calculateRecentHabitStats(checkIns.slice(0, 1), 2, now).totalCompletedItems).toBe(4);
      }
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('preserves the state through SQLite reload, editing another field, upload payload and daily details', async () => {
    await saveHabitLevel(date, 'bowel', 'not_today');
    await saveHabitLevel(date, 'water', 'low');
    await saveHabitLevel(date, 'fiber', 'medium');
    await saveHabitLevel(date, 'movement', 'good');

    const checkIn = (await listHabitCheckInsPage()).items[0]!;
    expect(checkIn).toMatchObject({ bowel: 'not_today', water: 'low', fiber: 'medium', movement: 'good' });
    expect(calculateHabitCompletion(checkIn)).toBe(4);
    expect(calculateHabitStreak([checkIn], new Date(2026, 8, 29, 12))).toBe(1);
    expect((await getDailyDataDetails(date)).summary.habit).toMatchObject({ bowel: 'not_today', completionCount: 4 });
    const uploads = database
      .prepare("SELECT payload_json FROM data_sync_outbox WHERE entity_type = 'habit_checkin'")
      .all();
    expect(uploads.length).toBeGreaterThan(0);
    for (const upload of uploads) expect(JSON.parse(String(upload.payload_json)).bowel).toBe('not_today');
    expect(getHabitLevelStandard('bowel', checkIn.bowel!, true).label).toBe('截至目前未排便');
    expect(getHabitLevelStandard('bowel', checkIn.bowel!, false).label).toBe('记录时尚未排便');
  });

  it('can replace and clear the state without losing the other habit records', async () => {
    await saveHabitLevel(date, 'bowel', 'not_today');
    await saveHabitLevel(date, 'water', 'low');
    await saveHabitLevel(date, 'bowel', 'low');
    expect((await getDailyDataDetails(date)).summary.habit).toMatchObject({ bowel: 'low', completionCount: 2 });
    await saveHabitLevel(date, 'bowel', null);
    expect((await listHabitCheckInsPage()).items[0]).toMatchObject({ bowel: null, water: 'low' });
    expect((await getDailyDataDetails(date)).summary.habit.completionCount).toBe(1);
  });

  it('rejects the bowel-only state on the other categories before writing', async () => {
    for (const key of ['water', 'fiber', 'movement'] as const) {
      await expect(saveHabitLevel(date, key, 'not_today')).rejects.toThrow('仅适用于排便记录');
    }
    expect((await listHabitCheckInsPage()).items).toEqual([]);
  });

  it('keeps the count through yesterday while today is unfinished, and stops at an actual gap', () => {
    const full = { water: 'low', fiber: 'low', movement: 'low', bowel: 'not_today', updatedAt: '' } as const;
    const yesterday = { ...full, date: '2026-11-30' };
    const earlier = { ...full, date: '2026-11-29' };
    const today = { ...full, date: '2026-12-01' };
    const now = new Date(2026, 11, 1, 0, 1);
    const previous = [yesterday, earlier];
    expect(getHabitStreakSummary(previous, now)).toEqual({ days: 2, throughDate: yesterday.date });
    expect(getHabitStreakSummary([...previous, { ...today, movement: null }], now)).toEqual({
      days: 2,
      throughDate: yesterday.date,
    });
    expect(getHabitStreakSummary([...previous, today], now)).toEqual({ days: 3, throughDate: today.date });
    expect(getHabitStreakSummary([earlier], now)).toEqual({ days: 0, throughDate: yesterday.date });
  });

  it('keeps explicit editor dates pinned and rejects invalid, future and expired links', () => {
    const today = '2026-03-01';
    expect(resolveHabitEditDate(undefined, today)).toBe(today);
    for (const valid of [today, '2026-02-28', '2025-12-02']) expect(resolveHabitEditDate(valid, today)).toBe(valid);
    for (const invalid of ['', '2026-02-29', '2026-03-02', '2025-12-01', ['2026-02-28']])
      expect(resolveHabitEditDate(invalid, today)).toBeNull();
    expect(resolveHabitEditDate('2026-02-28', '2026-03-02')).toBe('2026-02-28');
  });

  it('offers a correction only for an explicit passage on the selected day and never infers a level', async () => {
    const nextDate = '2026-09-30';
    await saveHabitLevel(date, 'bowel', 'not_today');
    await saveHabitLevel(nextDate, 'bowel', 'not_today');
    const observation = {
      id: 'first',
      localDate: date,
      startedAt: date + 'T08:00:00Z',
      endedAt: date + 'T08:10:00Z',
      durationSeconds: 600,
      feeling: 'smooth',
      bleeding: null,
      discomfort: null,
    } as const;
    await insertToiletSession(observation);
    await insertToiletSession({ ...observation, id: 'attempt', outcome: 'not_passed' });
    await insertToiletSession({
      ...observation,
      id: 'passed',
      localDate: nextDate,
      startedAt: nextDate + 'T08:00:00Z',
      endedAt: nextDate + 'T08:10:00Z',
      outcome: 'passed',
    });
    async function readDay(day: string) {
      const { summary, toiletSessions } = await getDailyDataDetails(day);
      return { bowel: summary.habit.bowel, conflict: hasBowelRecordConflict(summary.habit.bowel, toiletSessions) };
    }
    expect(await readDay(date)).toEqual({ bowel: 'not_today', conflict: false });
    expect(await readDay(nextDate)).toEqual({ bowel: 'not_today', conflict: true });
    await saveHabitLevel(nextDate, 'bowel', 'medium');
    expect(await readDay(nextDate)).toEqual({ bowel: 'medium', conflict: false });
    expect(await readDay(date)).toEqual({ bowel: 'not_today', conflict: false });
    await saveHabitLevel(nextDate, 'bowel', null);
    expect(await readDay(nextDate)).toEqual({ bowel: null, conflict: false });
  });
});
