import { performance } from 'node:perf_hooks';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  getDailyDataDetails,
  listDailyActivitySummaries,
  rebuildDailySummary,
  rebuildRecentDailySummaries,
} from '../../features/data/dailyData';
import { getLocalDateKey } from '../../features/habits/habitLogic';
import { buildLocalDateRange } from '../dateRange';
import { runMigrations } from '../migrations';
import { habitCheckInPageSql, toiletSessionPageSql, trainingSessionPageSql } from '../repositories/pageQueries';

const mocks = vi.hoisted(() => ({ initializeDatabase: vi.fn() }));
vi.mock('../db', () => ({ initializeDatabase: mocks.initializeDatabase }));

const historyDays = 3650;
const maximumBenchmarkDurationMs = 1000;
const now = new Date(2026, 6, 13, 12, 0, 0);

type QueryParameters = Record<string, SQLInputValue>;
type HabitRow = {
  bowel: string | null;
  date: string;
  fiber: string | null;
  movement: string | null;
  updated_at: string;
  water: string | null;
};
type ToiletRow = {
  bleeding: number;
  discomfort: number;
  duration_seconds: number;
  ended_at: string;
  feeling: string;
  id: string;
  started_at: string;
};
type TrainingRow = {
  completed_repetitions: number;
  feedback: string;
  end_reason: string;
  plan_json: string;
  duration_seconds: number;
  ended_at: string;
  id: string;
  is_completed: number;
  preset_id: string;
  started_at: string;
};

let database: DatabaseSync;
let statements: string[];

beforeEach(async () => {
  database = new DatabaseSync(':memory:');
  statements = [];
  const adapter = createExpoDatabaseAdapter(database);
  mocks.initializeDatabase.mockResolvedValue(adapter);
  await runMigrations(adapter);
  seedHistory(database);
});

afterEach(() => database.close());

describe('SQLite large-history performance', () => {
  it('rebuilds 90 days in four statements plus profile lookup and trimming, then reads details without writes', async () => {
    database.exec(`
      UPDATE training_sessions SET deleted_at = ended_at WHERE id = 'training-0-0';
      INSERT INTO local_data_profiles (id, created_at, updated_at) VALUES ('other', 'test', 'test');
      INSERT INTO habit_checkins (profile_id, date, water, updated_at)
      VALUES ('other', '${getLocalDateKey(now)}', 'low', 'test');
    `);
    statements.length = 0;
    await rebuildRecentDailySummaries(90, now);
    expect(statements).toHaveLength(6);
    const summaries = await listDailyActivitySummaries(90, now);
    expect(summaries).toHaveLength(90);
    expect(summaries[0]?.training.sessionCount).toBe(2);
    expect(summaries.at(-1)).toMatchObject({
      habit: { water: 'good' },
      training: { sessionCount: 1, completedSessionCount: 1 },
      toilet: { sessionCount: 1, medianDurationSeconds: 420 },
    });
    const yesterday = summaries.at(-2)!;
    statements.length = 0;
    const details = await getDailyDataDetails(yesterday.date);
    expect(details.summary).toEqual(yesterday);
    expect(details.trainingSessions.map((session) => session.id)).toEqual(['training-1-1', 'training-1-0']);
    expect(statements).toHaveLength(4);
    expect(statements.every((sql) => sql.trimStart().startsWith('SELECT'))).toBe(true);
    expect(await rebuildDailySummary(yesterday.date)).toEqual(yesterday);
  });

  it('keeps 30-day startup hydration bounded and index-backed', () => {
    const range = buildLocalDateRange(30, now);
    const habitParams = habitParameters(range.fromDate, range.toDateExclusive, 31);
    const sessionParams = sessionParameters(range.fromDateTime, range.toDateTimeExclusive, 251);

    const { durationMs, value } = measure(() => ({
      habits: queryAll<HabitRow>(database, habitCheckInPageSql, habitParams),
      toilets: queryAll<ToiletRow>(database, toiletSessionPageSql, sessionParams),
      trainings: queryAll<TrainingRow>(database, trainingSessionPageSql, sessionParams),
    }));

    expect(value.habits).toHaveLength(30);
    expect(value.toilets).toHaveLength(30);
    expect(value.trainings).toHaveLength(60);
    expect(durationMs).toBeLessThan(maximumBenchmarkDurationMs);
    expect(queryPlan(database, habitCheckInPageSql, habitParams)).toContain('idx_habit_checkins_profile_date');
    expect(queryPlan(database, toiletSessionPageSql, sessionParams)).toContain(
      'idx_toilet_sessions_profile_ended_at_id',
    );
    expect(queryPlan(database, trainingSessionPageSql, sessionParams)).toContain(
      'idx_training_sessions_profile_ended_at_id',
    );
  });

  it('pages a large training history with a stable composite cursor', () => {
    const firstParams = sessionParameters(null, null, 101);
    const firstPage = queryAll<TrainingRow>(database, trainingSessionPageSql, firstParams).slice(0, 100);
    const lastFirstRow = firstPage.at(-1);
    expect(lastFirstRow).toBeDefined();

    const secondParams = sessionParameters(null, null, 101, lastFirstRow?.ended_at, lastFirstRow?.id);
    const { durationMs, value: secondPage } = measure(() =>
      queryAll<TrainingRow>(database, trainingSessionPageSql, secondParams).slice(0, 100),
    );

    expect(firstPage).toHaveLength(100);
    expect(secondPage).toHaveLength(100);
    expect(new Set([...firstPage, ...secondPage].map((row) => row.id))).toHaveLength(200);
    expect(secondPage[0]?.ended_at <= (lastFirstRow?.ended_at ?? '')).toBe(true);
    expect(durationMs).toBeLessThan(maximumBenchmarkDurationMs);
    expect(queryPlan(database, trainingSessionPageSql, secondParams)).toContain(
      'idx_training_sessions_profile_ended_at_id',
    );
  });
});

function createExpoDatabaseAdapter(source: DatabaseSync) {
  return {
    execAsync: async (sql: string) => source.exec(sql),
    runAsync: async (sql: string, params: QueryParameters) => {
      statements.push(sql);
      return source.prepare(sql).run(params);
    },
    getAllAsync: async <T>(sql: string, params: QueryParameters = {}) => {
      statements.push(sql);
      return source.prepare(sql).all(params) as T[];
    },
    getFirstAsync: async <T>(sql: string, params: QueryParameters = {}) => {
      statements.push(sql);
      return (source.prepare(sql).get(params) as T | undefined) ?? null;
    },
    withTransactionAsync: async (operation: () => Promise<void>) => {
      source.exec('BEGIN');
      try {
        await operation();
        source.exec('COMMIT');
      } catch (error) {
        source.exec('ROLLBACK');
        throw error;
      }
    },
  } as unknown as SQLiteDatabase;
}

function seedHistory(source: DatabaseSync) {
  const insertHabit = source.prepare(`
    INSERT INTO habit_checkins (date, water, fiber, movement, bowel, updated_at)
    VALUES (?, 'good', 'good', 'good', 'good', ?)
  `);
  const insertToilet = source.prepare(`
    INSERT INTO toilet_sessions
      (id, started_at, ended_at, local_date, duration_seconds, feeling, discomfort, bleeding)
    VALUES (?, ?, ?, ?, 420, 'normal', 0, 0)
  `);
  const insertTraining = source.prepare(`
    INSERT INTO training_sessions
      (id, preset_id, started_at, ended_at, local_date, duration_seconds, completed_repetitions, is_completed, feedback, end_reason, plan_json)
    VALUES (?, 'standard', ?, ?, ?, 120, 12, 1, 'unanswered', 'completed', '{"contractSeconds":5,"relaxSeconds":5,"repetitions":12}')
  `);

  source.exec('BEGIN');
  try {
    for (let dayIndex = 0; dayIndex < historyDays; dayIndex += 1) {
      const day = new Date(now);
      day.setDate(now.getDate() - dayIndex);
      const dateKey = getLocalDateKey(day);
      const toiletStartedAt = atLocalTime(day, 8, 0);
      const toiletEndedAt = atLocalTime(day, 8, 7);
      insertHabit.run(dateKey, toiletEndedAt);
      insertToilet.run(`toilet-${dayIndex}`, toiletStartedAt, toiletEndedAt, dateKey);

      for (let sessionIndex = 0; sessionIndex < 2; sessionIndex += 1) {
        const startedAt = atLocalTime(day, 18, sessionIndex * 10);
        const endedAt = atLocalTime(day, 18, sessionIndex * 10 + 2);
        insertTraining.run(`training-${dayIndex}-${sessionIndex}`, startedAt, endedAt, dateKey);
      }
    }
    source.exec('COMMIT');
  } catch (error) {
    source.exec('ROLLBACK');
    throw error;
  }
}

function atLocalTime(date: Date, hours: number, minutes: number) {
  const value = new Date(date);
  value.setHours(hours, minutes, 0, 0);
  return value.toISOString();
}

function habitParameters(fromDate: string | null, toDateExclusive: string | null, queryLimit: number) {
  return { $cursorDate: null, $fromDate: fromDate, $queryLimit: queryLimit, $toDateExclusive: toDateExclusive };
}

function sessionParameters(
  fromDateTime: string | null,
  toDateTimeExclusive: string | null,
  queryLimit: number,
  cursorEndedAt: string | null = null,
  cursorId: string | null = null,
) {
  return {
    $cursorEndedAt: cursorEndedAt,
    $cursorId: cursorId,
    $fromDateTime: fromDateTime,
    $queryLimit: queryLimit,
    $toDateTimeExclusive: toDateTimeExclusive,
  };
}

function queryAll<T>(source: DatabaseSync, sql: string, parameters: QueryParameters) {
  return source.prepare(sql).all(parameters) as T[];
}

function queryPlan(source: DatabaseSync, sql: string, parameters: QueryParameters) {
  return source
    .prepare(`EXPLAIN QUERY PLAN ${sql}`)
    .all(parameters)
    .map((row) => String(row.detail))
    .join(' ');
}

function measure<T>(operation: () => T) {
  const startedAt = performance.now();
  const value = operation();
  return { durationMs: performance.now() - startedAt, value };
}
