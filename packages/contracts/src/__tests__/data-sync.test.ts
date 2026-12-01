import { describe, expect, it } from 'vitest';

import {
  buildDailyActivitySummary,
  dailyActivitySummarySchema,
  dataSyncMutationSchema,
  dataSyncPushRequestSchema,
  friendHabitDataSchema,
  friendToiletDataSchema,
  habitCheckInSyncPayloadSchema,
  toiletSessionSyncPayloadSchema,
} from '../index.js';

const identity = {
  changedAt: '2026-07-21T08:00:00.000Z',
  entityId: 'record-1',
  mutationId: 'mutation-1',
  operation: 'upsert' as const,
};

describe('full data sync contracts', () => {
  it('preserves no bowel movement as a recorded state without treating it as a nutrition or activity level', () => {
    const payload = { date: '2026-09-29', bowel: 'not_today', water: 'low', fiber: 'medium', movement: 'good' };
    expect(habitCheckInSyncPayloadSchema.parse(payload)).toEqual(payload);
    expect(
      friendHabitDataSchema.parse({
        bowel: 'not_today',
        water: 'low',
        fiber: 'medium',
        movement: 'good',
        level: 'detailed',
        completionCount: 4,
        streakDays: 1,
      }),
    ).toMatchObject({ bowel: 'not_today', completionCount: 4 });
    for (const key of ['water', 'fiber', 'movement']) {
      expect(habitCheckInSyncPayloadSchema.safeParse({ ...payload, [key]: 'not_today' }).success).toBe(false);
    }
  });
  it('validates entity-specific payloads', () => {
    const request = {
      mutations: [
        {
          ...identity,
          entityType: 'training_session',
          payload: {
            completedRepetitions: 12,
            feedback: 'unanswered' as const,
            endReason: 'completed' as const,
            plan: { contractSeconds: 5, relaxSeconds: 5, repetitions: 12 },
            durationSeconds: 120,
            endedAt: '2026-07-21T08:02:00.000Z',
            isCompleted: true,
            localDate: '2026-07-21',
            presetId: 'standard',
            startedAt: '2026-07-21T08:00:00.000Z',
          },
        },
      ],
      timeZone: 'Asia/Shanghai',
    };

    expect(dataSyncPushRequestSchema.safeParse(request).success).toBe(true);
    expect(
      dataSyncMutationSchema.safeParse({
        ...identity,
        entityType: 'habit_checkin',
        payload: request.mutations[0]?.payload,
      }).success,
    ).toBe(false);
  });

  it('requires null payloads for tombstones', () => {
    expect(
      dataSyncMutationSchema.safeParse({
        ...identity,
        entityType: 'toilet_session',
        operation: 'delete',
        payload: null,
      }).success,
    ).toBe(true);
    expect(
      dataSyncMutationSchema.safeParse({
        ...identity,
        entityType: 'toilet_session',
        operation: 'delete',
        payload: {},
      }).success,
    ).toBe(false);
  });

  it('validates the high-dimensional daily summary', () => {
    expect(
      dailyActivitySummarySchema.safeParse({
        date: '2026-07-21',
        habit: { bowel: 'good', completionCount: 4, fiber: 'good', movement: 'medium', water: 'good' },
        toilet: {
          attentionCount: 1,
          colorCounts: { normal: 1 },
          feelingCounts: { smooth: 1 },
          longSessionCount: 0,
          maxDurationSeconds: 360,
          medianDurationSeconds: 360,
          sessionCount: 1,
          shapeCounts: { formed: 1 },
          signalCounts: { 腹胀: 1 },
          totalDurationSeconds: 360,
        },
        training: { completedRepetitions: 12, completedSessionCount: 1, sessionCount: 1, totalDurationSeconds: 120 },
      }).success,
    ).toBe(true);
  });

  it('calculates daily totals consistently for partial training and custom signal labels', () => {
    const toilet = { bleeding: false, discomfort: false, feeling: 'normal' };
    const summary = buildDailyActivitySummary(
      '2026-07-21',
      [{ durationSeconds: 15, completedRepetitions: 2, isCompleted: false }],
      { bowel: 'not_today', water: 'low', movement: null, fiber: null },
      [
        { ...toilet, durationSeconds: 301, signals: [{ label: 'constructor' }] },
        { ...toilet, durationSeconds: 600, signals: [{ label: 'constructor' }, { label: '__proto__' }] },
      ],
    );
    const detailed = { ...summary.toilet, level: 'detailed', toiletRecorded: true };
    const shared = friendToiletDataSchema.parse(detailed);
    if (shared.level !== 'detailed') throw new Error('Expected detailed toilet data');
    for (const counts of [dailyActivitySummarySchema.parse(summary).toilet.signalCounts, shared.signalCounts]) {
      expect(Object.entries(counts)).toEqual([
        ['constructor', 2],
        ['__proto__', 1],
      ]);
    }
    expect(
      friendToiletDataSchema.safeParse({ ...detailed, signalCounts: Object.fromEntries([['__proto__', -1]]) }).success,
    ).toBe(false);
    expect(summary).toMatchObject({
      habit: { bowel: 'not_today', completionCount: 2 },
      training: { sessionCount: 1, completedSessionCount: 0, completedRepetitions: 2 },
      toilet: {
        attentionCount: 2,
        longSessionCount: 1,
        medianDurationSeconds: 451,
        maxDurationSeconds: 600,
        totalDurationSeconds: 901,
      },
    });
  });

  it('keeps an unreported feeling and untimed observation out of feeling and duration statistics', () => {
    const timed = { bleeding: null, discomfort: null, durationSeconds: 75, feeling: null };
    const manual = { bleeding: true, discomfort: null, durationSeconds: null, feeling: null };
    const day = buildDailyActivitySummary('2026-07-21', [], null, [timed, manual]);
    expect(day.toilet).toMatchObject({
      sessionCount: 2,
      attentionCount: 1,
      feelingCounts: {},
      medianDurationSeconds: 75,
      maxDurationSeconds: 75,
      totalDurationSeconds: 75,
    });
    expect(buildDailyActivitySummary('2026-07-21', [], null, [manual]).toilet).toMatchObject({
      sessionCount: 1,
      medianDurationSeconds: null,
      maxDurationSeconds: null,
      totalDurationSeconds: null,
    });
  });

  it('counts explicit feelings and excludes the ambiguous preselected value in legacy sessions', () => {
    const visit = { bleeding: false, discomfort: false, durationSeconds: 20, feeling: 'normal' };
    const day = buildDailyActivitySummary('2026-07-21', [], null, [
      visit,
      { ...visit, source: 'timer' },
      { ...visit, feeling: 'smooth' },
    ]);
    expect(day.toilet.feelingCounts).toEqual({ normal: 1, smooth: 1 });
    expect(day.toilet.sessionCount).toBe(3);
  });

  it('accepts date-only symptom observations while rejecting contradictory timer and stool details', () => {
    const observation = {
      source: 'manual',
      timePrecision: 'day',
      outcome: 'not_passed',
      feeling: null,
      discomfort: null,
      bleeding: true,
      startedAt: identity.changedAt,
      endedAt: identity.changedAt,
      localDate: '2026-07-21',
      durationSeconds: null,
      signals: [],
      stoolShape: null,
      stoolColor: null,
    };
    expect(toiletSessionSyncPayloadSchema.safeParse(observation).success).toBe(true);
    expect(toiletSessionSyncPayloadSchema.safeParse({ ...observation, source: 'timer' }).success).toBe(false);
    expect(toiletSessionSyncPayloadSchema.safeParse({ ...observation, stoolShape: 'hard' }).success).toBe(false);
  });

  it('defaults the maximum toilet duration for summaries written before the field existed', () => {
    const result = dailyActivitySummarySchema.safeParse({
      date: '2026-07-21',
      habit: { bowel: null, completionCount: 0, fiber: null, movement: null, water: null },
      toilet: {
        attentionCount: 0,
        colorCounts: {},
        feelingCounts: {},
        longSessionCount: 0,
        medianDurationSeconds: 0,
        sessionCount: 0,
        shapeCounts: {},
        signalCounts: {},
        totalDurationSeconds: 0,
      },
      training: { completedRepetitions: 0, completedSessionCount: 0, sessionCount: 0, totalDurationSeconds: 0 },
    });

    expect(result.success).toBe(true);
    if (result.success) expect(result.data.toilet.maxDurationSeconds).toBeNull();
  });
});
