import { z } from 'zod';

import { isoDateSchema, isoDateTimeSchema } from './common.js';
import {
  trainingPresetIdSchema,
  trainingParametersSchema,
  trainingFeedbackSchema,
  trainingEndReasonSchema,
  trainingPreferencesSchema,
  validTrainingParameters,
} from './training.js';

export const dataSyncEntityTypeSchema = z.enum([
  'training_session',
  'training_preferences',
  'habit_checkin',
  'toilet_session',
  'toilet_signal_preset',
]);
export type DataSyncEntityType = z.infer<typeof dataSyncEntityTypeSchema>;

const habitLevelSchema = z.enum(['low', 'medium', 'good']);
export const bowelStatusSchema = z.enum(['low', 'medium', 'good', 'not_today']);
const toiletFeelingSchema = z.enum(['smooth', 'normal', 'difficult']);
const toiletStoolShapeSchema = z.enum(['hard', 'formed', 'loose']);
const toiletStoolColorSchema = z.enum(['normal', 'attention']);
const toiletSignalSchema = z.object({ id: z.string().min(1).max(100), label: z.string().min(1).max(12) }).strict();

export const trainingSessionSyncPayloadSchema = z
  .object({
    completedRepetitions: z.number().int().min(0),
    feedback: trainingFeedbackSchema,
    endReason: trainingEndReasonSchema,
    plan: trainingParametersSchema,
    durationSeconds: z.number().int().min(0),
    endedAt: isoDateTimeSchema,
    isCompleted: z.boolean(),
    localDate: isoDateSchema,
    presetId: trainingPresetIdSchema,
    startedAt: isoDateTimeSchema,
  })
  .strict()
  .superRefine((session, context) => {
    if (
      !validTrainingParameters(session.presetId, session.plan) ||
      session.completedRepetitions > session.plan.repetitions ||
      (session.endReason === 'completed' && !session.isCompleted)
    ) {
      context.addIssue({ code: 'custom', message: 'Invalid training session.' });
    }
  });
export type TrainingSessionSyncPayload = z.infer<typeof trainingSessionSyncPayloadSchema>;

export const habitCheckInSyncPayloadSchema = z
  .object({
    bowel: bowelStatusSchema.nullable(),
    date: isoDateSchema,
    fiber: habitLevelSchema.nullable(),
    movement: habitLevelSchema.nullable(),
    water: habitLevelSchema.nullable(),
  })
  .strict();
export type HabitCheckInSyncPayload = z.infer<typeof habitCheckInSyncPayloadSchema>;

export const toiletSessionSyncPayloadSchema = z
  .object({
    bleeding: z.boolean().nullable(),
    discomfort: z.boolean().nullable(),
    durationSeconds: z.number().int().min(0).nullable(),
    endedAt: isoDateTimeSchema,
    feeling: toiletFeelingSchema.nullable(),
    outcome: z.enum(['passed', 'not_passed']).nullable().optional(),
    source: z.enum(['timer', 'manual']).optional(),
    timePrecision: z.enum(['day', 'minute']).optional(),
    localDate: isoDateSchema,
    signals: z.array(toiletSignalSchema).max(5),
    startedAt: isoDateTimeSchema,
    stoolColor: toiletStoolColorSchema.nullable(),
    stoolShape: toiletStoolShapeSchema.nullable(),
  })
  .strict()
  .superRefine((visit, context) => {
    if (visit.source !== 'manual' && (visit.durationSeconds === null || visit.timePrecision === 'day')) {
      context.addIssue({ code: 'custom', message: 'A timer requires its measured duration and time.' });
    }
    if (
      visit.outcome === 'not_passed' &&
      (visit.feeling !== null || visit.stoolShape !== null || visit.stoolColor !== null)
    ) {
      context.addIssue({
        code: 'custom',
        message: 'An unsuccessful attempt cannot include stool or passage characteristics.',
      });
    }
  });
export type ToiletSessionSyncPayload = z.infer<typeof toiletSessionSyncPayloadSchema>;

export const toiletSignalPresetSyncPayloadSchema = z
  .object({
    createdAt: isoDateTimeSchema,
    label: z.string().min(1).max(12),
  })
  .strict();
export type ToiletSignalPresetSyncPayload = z.infer<typeof toiletSignalPresetSyncPayloadSchema>;

export const dataSyncPayloadSchema = z.union([
  trainingSessionSyncPayloadSchema,
  trainingPreferencesSchema,
  habitCheckInSyncPayloadSchema,
  toiletSessionSyncPayloadSchema,
  toiletSignalPresetSyncPayloadSchema,
]);
export type DataSyncPayload = z.infer<typeof dataSyncPayloadSchema>;

const mutationBaseSchema = z.object({
  changedAt: isoDateTimeSchema,
  entityId: z.string().min(1).max(120),
  entityType: dataSyncEntityTypeSchema,
  mutationId: z.string().min(1).max(120),
});

export const dataSyncMutationSchema = z
  .discriminatedUnion('operation', [
    mutationBaseSchema.extend({ operation: z.literal('delete'), payload: z.null() }).strict(),
    mutationBaseSchema.extend({ operation: z.literal('upsert'), payload: dataSyncPayloadSchema }).strict(),
  ])
  .superRefine((mutation, context) => {
    if (
      mutation.entityType === 'training_preferences' &&
      (mutation.entityId !== 'preferences' || mutation.operation !== 'upsert')
    )
      context.addIssue({ code: 'custom', message: 'Training preferences require the singleton upsert.' });
    if (mutation.operation !== 'upsert') return;
    const payloadSchemas = {
      habit_checkin: habitCheckInSyncPayloadSchema,
      toilet_session: toiletSessionSyncPayloadSchema,
      toilet_signal_preset: toiletSignalPresetSyncPayloadSchema,
      training_session: trainingSessionSyncPayloadSchema,
      training_preferences: trainingPreferencesSchema,
    } as const;
    if (!payloadSchemas[mutation.entityType].safeParse(mutation.payload).success) {
      context.addIssue({ code: 'custom', message: 'Payload does not match entity type.', path: ['payload'] });
    }
  });
export type DataSyncMutation = z.infer<typeof dataSyncMutationSchema>;

export const dataSyncChangeSchema = z
  .object({
    entityId: z.string(),
    entityType: dataSyncEntityTypeSchema,
    operation: z.enum(['delete', 'upsert']),
    payload: dataSyncPayloadSchema.nullable(),
    serverUpdatedAt: isoDateTimeSchema,
    version: z.number().int().positive(),
  })
  .strict();
export type DataSyncChange = z.infer<typeof dataSyncChangeSchema>;

export const dataSyncPushRequestSchema = z
  .object({ mutations: z.array(dataSyncMutationSchema).min(1).max(100), timeZone: z.string().min(1).max(100) })
  .strict()
  .meta({ id: 'DataSyncPushRequest' });
export type DataSyncPushRequest = z.infer<typeof dataSyncPushRequestSchema>;

export const dataSyncPushResponseSchema = z
  .object({ acceptedMutationIds: z.array(z.string()), changes: z.array(dataSyncChangeSchema) })
  .strict()
  .meta({ id: 'DataSyncPushResponse' });
export type DataSyncPushResponse = z.infer<typeof dataSyncPushResponseSchema>;

export const dataSyncPullResponseSchema = z
  .object({
    changes: z.array(dataSyncChangeSchema),
    hasMore: z.boolean(),
    nextCursor: z.string(),
    resetRequired: z.boolean(),
  })
  .strict()
  .meta({ id: 'DataSyncPullResponse' });
export type DataSyncPullResponse = z.infer<typeof dataSyncPullResponseSchema>;

const countMapSchema = z.record(z.string(), z.number().int().min(0));

// A signal label is user text. Build own data properties so every label survives the JSON round trip.
export const signalCountsSchema = z
  .preprocess(
    (counts) => {
      if (counts === null || typeof counts !== 'object') return null;
      const prototype = Object.getPrototypeOf(counts);
      return prototype === Object.prototype || prototype === null ? Object.entries(counts) : null;
    },
    z.array(z.tuple([z.string(), z.number().int().min(0)])),
  )
  .transform((entries) => Object.fromEntries(entries))
  .meta({ type: 'object', additionalProperties: { type: 'integer', minimum: 0 } });

export const dailyActivitySummarySchema = z
  .object({
    date: isoDateSchema,
    habit: z
      .object({
        bowel: bowelStatusSchema.nullable(),
        completionCount: z.number().int().min(0).max(4),
        fiber: habitLevelSchema.nullable(),
        movement: habitLevelSchema.nullable(),
        water: habitLevelSchema.nullable(),
      })
      .strict(),
    toilet: z
      .object({
        attentionCount: z.number().int().min(0),
        colorCounts: countMapSchema,
        feelingCounts: countMapSchema,
        longSessionCount: z.number().int().min(0),
        maxDurationSeconds: z.number().int().min(0).nullable().default(null),
        medianDurationSeconds: z.number().int().min(0).nullable(),
        sessionCount: z.number().int().min(0),
        shapeCounts: countMapSchema,
        signalCounts: signalCountsSchema,
        totalDurationSeconds: z.number().int().min(0).nullable(),
      })
      .strict(),
    training: z
      .object({
        completedRepetitions: z.number().int().min(0),
        completedSessionCount: z.number().int().min(0),
        sessionCount: z.number().int().min(0),
        totalDurationSeconds: z.number().int().min(0),
      })
      .strict(),
  })
  .strict();
export type DailyActivitySummary = z.infer<typeof dailyActivitySummarySchema>;
