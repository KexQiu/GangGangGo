import { and, asc, eq, gt, inArray, isNull, lt, min, sql } from 'drizzle-orm';

import {
  buildDailyActivitySummary,
  habitCheckInSyncPayloadSchema,
  toiletSessionSyncPayloadSchema,
  toiletSignalPresetSyncPayloadSchema,
  trainingSessionSyncPayloadSchema,
  trainingPreferencesSchema,
  type DataSyncChange,
  type DataSyncEntityType,
  type DataSyncMutation,
  type DataSyncPullResponse,
  type DataSyncPushResponse,
} from '@xiaotidu/contracts';

import type { Database } from '../../db/client.js';
import {
  dailyActivitySummaries,
  dataSyncChanges,
  syncedHabitCheckIns,
  syncedToiletSessions,
  syncedToiletSignalPresets,
  syncedTrainingSessions,
  syncedTrainingPreferences,
} from '../../db/schema.js';
import type { CurrentUser } from '../users/userTypes.js';
import type { FriendService, ToiletFinishedSyncEvent } from '../friends/friendService.js';

const pullPageSize = 250;
const retentionDays = 90;

export type DataSyncService = {
  pull: (currentUser: CurrentUser, cursor: string) => Promise<DataSyncPullResponse>;
  push: (currentUser: CurrentUser, mutations: DataSyncMutation[], timeZone: string) => Promise<DataSyncPushResponse>;
};

export function createDrizzleDataSyncService(
  db: Database,
  options: { friendService?: FriendService } = {},
): DataSyncService {
  return {
    async pull(currentUser, cursor) {
      const parsedCursor = parseCursor(cursor);
      const [minimumRow] = await db
        .select({ version: min(dataSyncChanges.version) })
        .from(dataSyncChanges)
        .where(eq(dataSyncChanges.userId, currentUser.id));
      const minimumVersion = minimumRow?.version ?? null;
      const resetRequired = parsedCursor > 0 && minimumVersion !== null && parsedCursor < minimumVersion - 1;
      const effectiveCursor = resetRequired ? 0 : parsedCursor;
      const rows = await db
        .select()
        .from(dataSyncChanges)
        .where(and(eq(dataSyncChanges.userId, currentUser.id), gt(dataSyncChanges.version, effectiveCursor)))
        .orderBy(asc(dataSyncChanges.version))
        .limit(pullPageSize + 1);
      const page = rows.slice(0, pullPageSize);

      return {
        changes: page.map(rowToChange),
        hasMore: rows.length > pullPageSize,
        nextCursor: String(page.at(-1)?.version ?? effectiveCursor),
        resetRequired,
      };
    },
    async push(currentUser, mutations, timeZone) {
      const toiletEvents: ToiletFinishedSyncEvent[] = [];
      const response = await db.transaction(async (transaction) => {
        // Sequence allocation alone does not order commits. Serialize each user's
        // writers before allocating any version so a pull cursor cannot skip a late commit.
        await transaction.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${'data-sync:' + currentUser.id}, 0))`,
        );
        const acceptedAt = new Date();
        const acceptedMutationIds: string[] = [];
        const changes: DataSyncChange[] = [];
        const affectedDates = new Set<string>();
        const previousDates = await getPreviousUpsertDates(transaction, currentUser.id, mutations);
        const expiryForDate = createLocalDateExpiry(timeZone);

        for (const mutation of mutations) {
          const localDate = await getMutationLocalDate(transaction, currentUser.id, mutation);
          const expiresAt = localDate
            ? expiryForDate(localDate)
            : (mutation.entityType === 'toilet_signal_preset' || mutation.entityType === 'training_preferences') &&
                mutation.operation === 'upsert'
              ? null
              : new Date(acceptedAt.getTime() + retentionDays * 24 * 60 * 60 * 1000);
          if (expiresAt && expiresAt <= acceptedAt) {
            acceptedMutationIds.push(mutation.mutationId);
            continue;
          }
          const [insertedChange] = await transaction
            .insert(dataSyncChanges)
            .values({
              entityId: mutation.entityId,
              entityType: mutation.entityType,
              expiresAt,
              mutationId: mutation.mutationId,
              operation: mutation.operation,
              payload: mutation.payload,
              userId: currentUser.id,
            })
            .onConflictDoNothing({ target: [dataSyncChanges.userId, dataSyncChanges.mutationId] })
            .returning();
          const changeRow =
            insertedChange ??
            (
              await transaction
                .select()
                .from(dataSyncChanges)
                .where(
                  and(eq(dataSyncChanges.userId, currentUser.id), eq(dataSyncChanges.mutationId, mutation.mutationId)),
                )
                .limit(1)
            )[0];
          if (!changeRow) throw new Error('Failed to append data sync change.');

          const change = rowToChange(changeRow);
          collectToiletFinishedEvent(toiletEvents, change);

          if (!insertedChange) {
            acceptedMutationIds.push(mutation.mutationId);
            changes.push(change);
            continue;
          }

          await applyMutation(transaction, currentUser.id, mutation, changeRow.version, expiresAt);
          if (
            (mutation.entityType === 'toilet_signal_preset' || mutation.entityType === 'training_preferences') &&
            mutation.operation === 'delete'
          ) {
            await transaction
              .update(dataSyncChanges)
              .set({ expiresAt })
              .where(
                and(
                  eq(dataSyncChanges.userId, currentUser.id),
                  eq(dataSyncChanges.entityType, mutation.entityType),
                  eq(dataSyncChanges.entityId, mutation.entityId),
                ),
              );
          }
          if (localDate) affectedDates.add(localDate);
          const previousDate = previousDates.get(mutation.entityType)?.get(mutation.entityId);
          if (previousDate) affectedDates.add(previousDate);
          acceptedMutationIds.push(mutation.mutationId);
          changes.push(change);
        }

        await rebuildDailySummaries(transaction, currentUser.id, [...affectedDates], expiryForDate);

        return { acceptedMutationIds, changes };
      });
      if (options.friendService && toiletEvents.length) {
        await Promise.all(toiletEvents.map((event) => options.friendService!.recordToiletFinished(currentUser, event)));
      }
      return response;
    },
  };
}

export function createMockDataSyncService(options: { friendService?: FriendService } = {}): DataSyncService {
  const changesByUser = new Map<string, DataSyncChange[]>();
  const mutationChangesByUser = new Map<string, Map<string, DataSyncChange>>();
  let version = 0;

  return {
    async pull(currentUser, cursor) {
      const parsedCursor = parseCursor(cursor);
      const all = changesByUser.get(currentUser.id) ?? [];
      const rows = all.filter((change) => change.version > parsedCursor).slice(0, pullPageSize + 1);
      const page = rows.slice(0, pullPageSize);
      return {
        changes: page,
        hasMore: rows.length > pullPageSize,
        nextCursor: String(page.at(-1)?.version ?? parsedCursor),
        resetRequired: false,
      };
    },
    async push(currentUser, mutations) {
      const accepted = mutationChangesByUser.get(currentUser.id) ?? new Map<string, DataSyncChange>();
      const userChanges = changesByUser.get(currentUser.id) ?? [];
      const responseChanges: DataSyncChange[] = [];
      const toiletEvents: ToiletFinishedSyncEvent[] = [];
      for (const mutation of mutations) {
        const existing = accepted.get(mutation.mutationId);
        if (existing) {
          responseChanges.push(existing);
          collectToiletFinishedEvent(toiletEvents, existing);
          continue;
        }
        version += 1;
        const change: DataSyncChange = {
          entityId: mutation.entityId,
          entityType: mutation.entityType,
          operation: mutation.operation,
          payload: mutation.payload,
          serverUpdatedAt: new Date().toISOString(),
          version,
        };
        accepted.set(mutation.mutationId, change);
        userChanges.push(change);
        responseChanges.push(change);
        collectToiletFinishedEvent(toiletEvents, mutation);
      }
      mutationChangesByUser.set(currentUser.id, accepted);
      changesByUser.set(currentUser.id, userChanges);
      if (options.friendService) {
        await Promise.all(toiletEvents.map((event) => options.friendService!.recordToiletFinished(currentUser, event)));
      }
      return { acceptedMutationIds: mutations.map((mutation) => mutation.mutationId), changes: responseChanges };
    },
  };
}

// A diary entry may describe an earlier visit. Only completed timers produce live friend notifications.
function collectToiletFinishedEvent(
  events: ToiletFinishedSyncEvent[],
  change: Pick<DataSyncChange, 'entityType' | 'entityId' | 'operation' | 'payload'>,
) {
  if (change.entityType !== 'toilet_session' || change.operation !== 'upsert') return;
  const payload = toiletSessionSyncPayloadSchema.parse(change.payload);
  if (payload.source === 'manual' || payload.durationSeconds === null) return;
  events.push({ durationSeconds: payload.durationSeconds, endedAt: payload.endedAt, sourceEntityId: change.entityId });
}

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

async function applyMutation(
  transaction: Transaction,
  userId: string,
  mutation: DataSyncMutation,
  version: number,
  expiresAt: Date | null,
) {
  if (mutation.entityType === 'training_preferences') {
    if (mutation.operation === 'upsert') {
      const value = trainingPreferencesSchema.parse(mutation.payload);
      await transaction
        .insert(syncedTrainingPreferences)
        .values({ userId, recordId: mutation.entityId, value, syncVersion: version })
        .onConflictDoUpdate({
          target: syncedTrainingPreferences.userId,
          set: { value, syncVersion: version, updatedAt: new Date(), expiresAt: null, deletedAt: null },
        });
    }
    return;
  }
  if (mutation.operation === 'delete') {
    const values = { deletedAt: new Date(), expiresAt, syncVersion: version, updatedAt: new Date() };
    if (mutation.entityType === 'training_session') {
      await transaction
        .update(syncedTrainingSessions)
        .set(values)
        .where(and(eq(syncedTrainingSessions.userId, userId), eq(syncedTrainingSessions.recordId, mutation.entityId)));
    } else if (mutation.entityType === 'habit_checkin') {
      await transaction
        .update(syncedHabitCheckIns)
        .set(values)
        .where(and(eq(syncedHabitCheckIns.userId, userId), eq(syncedHabitCheckIns.recordId, mutation.entityId)));
    } else if (mutation.entityType === 'toilet_session') {
      await transaction
        .update(syncedToiletSessions)
        .set(values)
        .where(and(eq(syncedToiletSessions.userId, userId), eq(syncedToiletSessions.recordId, mutation.entityId)));
    } else {
      await transaction
        .update(syncedToiletSignalPresets)
        .set(values)
        .where(
          and(eq(syncedToiletSignalPresets.userId, userId), eq(syncedToiletSignalPresets.recordId, mutation.entityId)),
        );
    }
    return;
  }

  const updatedAt = new Date();
  if (mutation.entityType === 'training_session') {
    const payload = trainingSessionSyncPayloadSchema.parse(mutation.payload);
    await transaction
      .insert(syncedTrainingSessions)
      .values({
        ...payload,
        endedAt: new Date(payload.endedAt),
        expiresAt,
        recordId: mutation.entityId,
        startedAt: new Date(payload.startedAt),
        syncVersion: version,
        userId,
      })
      .onConflictDoUpdate({
        target: [syncedTrainingSessions.userId, syncedTrainingSessions.recordId],
        set: {
          ...payload,
          deletedAt: null,
          endedAt: new Date(payload.endedAt),
          expiresAt,
          startedAt: new Date(payload.startedAt),
          syncVersion: version,
          updatedAt,
        },
      });
  } else if (mutation.entityType === 'habit_checkin') {
    const payload = habitCheckInSyncPayloadSchema.parse(mutation.payload);
    await transaction
      .insert(syncedHabitCheckIns)
      .values({
        ...payload,
        expiresAt,
        localDate: payload.date,
        recordId: mutation.entityId,
        syncVersion: version,
        userId,
      })
      .onConflictDoUpdate({
        target: [syncedHabitCheckIns.userId, syncedHabitCheckIns.recordId],
        set: { ...payload, deletedAt: null, expiresAt, localDate: payload.date, syncVersion: version, updatedAt },
      });
  } else if (mutation.entityType === 'toilet_session') {
    const payload = toiletSessionSyncPayloadSchema.parse(mutation.payload);
    const observation = {
      ...payload,
      outcome: payload.outcome ?? null,
      source: payload.source ?? null,
      timePrecision: payload.timePrecision ?? 'minute',
    };
    await transaction
      .insert(syncedToiletSessions)
      .values({
        ...observation,
        endedAt: new Date(payload.endedAt),
        expiresAt,
        recordId: mutation.entityId,
        startedAt: new Date(payload.startedAt),
        syncVersion: version,
        userId,
      })
      .onConflictDoUpdate({
        target: [syncedToiletSessions.userId, syncedToiletSessions.recordId],
        set: {
          ...observation,
          deletedAt: null,
          endedAt: new Date(payload.endedAt),
          expiresAt,
          startedAt: new Date(payload.startedAt),
          syncVersion: version,
          updatedAt,
        },
      });
  } else {
    const payload = toiletSignalPresetSyncPayloadSchema.parse(mutation.payload);
    await transaction
      .insert(syncedToiletSignalPresets)
      .values({
        createdAt: new Date(payload.createdAt),
        expiresAt: null,
        label: payload.label,
        recordId: mutation.entityId,
        syncVersion: version,
        userId,
      })
      .onConflictDoUpdate({
        target: [syncedToiletSignalPresets.userId, syncedToiletSignalPresets.label],
        set: { deletedAt: null, recordId: mutation.entityId, syncVersion: version, updatedAt },
      });
  }
}

async function getMutationLocalDate(transaction: Transaction, userId: string, mutation: DataSyncMutation) {
  if (mutation.operation === 'upsert') {
    if (mutation.entityType === 'training_session')
      return trainingSessionSyncPayloadSchema.parse(mutation.payload).localDate;
    if (mutation.entityType === 'habit_checkin') return habitCheckInSyncPayloadSchema.parse(mutation.payload).date;
    if (mutation.entityType === 'toilet_session')
      return toiletSessionSyncPayloadSchema.parse(mutation.payload).localDate;
    return null;
  }

  const table = datedEntityTables.get(mutation.entityType);
  if (!table) return null;
  const [row] = await transaction
    .select({ localDate: table.localDate })
    .from(table)
    .where(and(eq(table.userId, userId), eq(table.recordId, mutation.entityId)));
  return row?.localDate ?? null;
}

const datedEntityTables = new Map<
  DataSyncEntityType,
  typeof syncedTrainingSessions | typeof syncedHabitCheckIns | typeof syncedToiletSessions
>([
  ['training_session', syncedTrainingSessions],
  ['habit_checkin', syncedHabitCheckIns],
  ['toilet_session', syncedToiletSessions],
]);

async function getPreviousUpsertDates(transaction: Transaction, userId: string, mutations: DataSyncMutation[]) {
  const records = new Map<DataSyncEntityType, Map<string, string>>();
  for (const [entityType, table] of datedEntityTables) {
    const ids = mutations
      .filter((item) => item.operation === 'upsert' && item.entityType === entityType)
      .map((item) => item.entityId);
    if (!ids.length) continue;
    const rows = await transaction
      .select({ recordId: table.recordId, localDate: table.localDate })
      .from(table)
      .where(and(eq(table.userId, userId), inArray(table.recordId, ids), isNull(table.deletedAt)));
    records.set(entityType, new Map(rows.map((row) => [row.recordId, row.localDate])));
  }
  return records;
}

async function rebuildDailySummaries(
  transaction: Transaction,
  userId: string,
  dates: string[],
  expiryForDate: (date: string) => Date,
) {
  if (!dates.length) return;
  const [training, habits, toilets] = await Promise.all([
    transaction
      .select({
        localDate: syncedTrainingSessions.localDate,
        completedRepetitions: syncedTrainingSessions.completedRepetitions,
        durationSeconds: syncedTrainingSessions.durationSeconds,
        isCompleted: syncedTrainingSessions.isCompleted,
      })
      .from(syncedTrainingSessions)
      .where(
        and(
          eq(syncedTrainingSessions.userId, userId),
          inArray(syncedTrainingSessions.localDate, dates),
          isNull(syncedTrainingSessions.deletedAt),
        ),
      ),
    transaction
      .select({
        localDate: syncedHabitCheckIns.localDate,
        bowel: syncedHabitCheckIns.bowel,
        fiber: syncedHabitCheckIns.fiber,
        movement: syncedHabitCheckIns.movement,
        water: syncedHabitCheckIns.water,
      })
      .from(syncedHabitCheckIns)
      .where(
        and(
          eq(syncedHabitCheckIns.userId, userId),
          inArray(syncedHabitCheckIns.localDate, dates),
          isNull(syncedHabitCheckIns.deletedAt),
        ),
      ),
    transaction
      .select({
        localDate: syncedToiletSessions.localDate,
        bleeding: syncedToiletSessions.bleeding,
        discomfort: syncedToiletSessions.discomfort,
        durationSeconds: syncedToiletSessions.durationSeconds,
        feeling: syncedToiletSessions.feeling,
        source: syncedToiletSessions.source,
        signals: syncedToiletSessions.signals,
        stoolColor: syncedToiletSessions.stoolColor,
        stoolShape: syncedToiletSessions.stoolShape,
      })
      .from(syncedToiletSessions)
      .where(
        and(
          eq(syncedToiletSessions.userId, userId),
          inArray(syncedToiletSessions.localDate, dates),
          isNull(syncedToiletSessions.deletedAt),
        ),
      ),
  ]);
  const trainingByDate = groupByLocalDate(training);
  const habitsByDate = new Map(habits.map((row) => [row.localDate, row]));
  const toiletsByDate = groupByLocalDate(toilets);
  await transaction
    .insert(dailyActivitySummaries)
    .values(
      dates.map((date) => ({
        expiresAt: expiryForDate(date),
        localDate: date,
        summary: buildDailyActivitySummary(
          date,
          trainingByDate.get(date),
          habitsByDate.get(date),
          toiletsByDate.get(date),
        ),
        userId,
      })),
    )
    .onConflictDoUpdate({
      target: [dailyActivitySummaries.userId, dailyActivitySummaries.localDate],
      set: { expiresAt: sql`excluded.expires_at`, summary: sql`excluded.summary`, updatedAt: new Date() },
    });
}

function groupByLocalDate<Row extends { localDate: string }>(rows: Row[]) {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const group = groups.get(row.localDate);
    if (group) group.push(row);
    else groups.set(row.localDate, [row]);
  }
  return groups;
}

function rowToChange(row: typeof dataSyncChanges.$inferSelect): DataSyncChange {
  return {
    entityId: row.entityId,
    entityType: row.entityType as DataSyncEntityType,
    operation: row.operation as 'delete' | 'upsert',
    payload: row.payload,
    serverUpdatedAt: row.createdAt.toISOString(),
    version: row.version,
  };
}

function parseCursor(cursor: string) {
  const value = Number(cursor || '0');
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

export function expirationForLocalDate(date: string, timeZone: string) {
  return createLocalDateExpiry(timeZone)(date);
}

function createLocalDateExpiry(timeZone: string) {
  let formatter: Intl.DateTimeFormat | undefined;
  try {
    formatter = new Intl.DateTimeFormat('en-CA', {
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
      minute: '2-digit',
      month: '2-digit',
      second: '2-digit',
      timeZone,
      year: 'numeric',
    });
  } catch {
    // Unknown time zones safely fall back to UTC.
  }
  return (date: string) => {
    const [year, month, day] = date.split('-').map(Number);
    const midnight = Date.UTC(year!, month! - 1, day! + retentionDays);
    if (!formatter) return new Date(midnight);
    // The offset before the target date selects the first midnight when clocks turn back.
    const previousDay = midnight - 86_400_000;
    const candidate = midnight + previousDay - localWallTime(formatter, previousDay);
    const rendered = localWallTime(formatter, candidate);
    if (rendered === midnight) return new Date(candidate);
    const adjusted = candidate + midnight - rendered;
    if (localWallTime(formatter, adjusted) === midnight) return new Date(adjusted);

    // Midnight lies inside a clock jump. Find the first real instant on or after that date.
    let before = Math.min(candidate, adjusted) / 1000;
    let after = Math.max(candidate, adjusted) / 1000;
    while (after - before > 1) {
      const middle = Math.floor((before + after) / 2);
      if (localWallTime(formatter, middle * 1000) < midnight) before = middle;
      else after = middle;
    }
    return new Date(after * 1000);
  };
}

function localWallTime(formatter: Intl.DateTimeFormat, instant: number) {
  const parts = Object.fromEntries(formatter.formatToParts(instant).map((part) => [part.type, part.value]));
  return Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
}

export async function purgeExpiredSyncedData(db: Database, now = new Date()) {
  return db.transaction(async (transaction) => {
    const conditions = [
      lt(syncedTrainingSessions.expiresAt, now),
      lt(syncedHabitCheckIns.expiresAt, now),
      lt(syncedToiletSessions.expiresAt, now),
      lt(dailyActivitySummaries.expiresAt, now),
      lt(dataSyncChanges.expiresAt, now),
    ];
    const results = await Promise.all([
      transaction.delete(syncedTrainingSessions).where(conditions[0]!),
      transaction.delete(syncedHabitCheckIns).where(conditions[1]!),
      transaction.delete(syncedToiletSessions).where(conditions[2]!),
      transaction.delete(dailyActivitySummaries).where(conditions[3]!),
      transaction.delete(dataSyncChanges).where(conditions[4]!),
    ]);
    return results.length;
  });
}
