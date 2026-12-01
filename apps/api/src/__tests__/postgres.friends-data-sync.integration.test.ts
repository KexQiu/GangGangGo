import { createDefaultTrainingPreferences } from '@xiaotidu/contracts';
import { randomUUID } from 'node:crypto';

import type { DataSyncMutation, ToiletSessionSyncPayload } from '@xiaotidu/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

import type { DatabaseClient } from '../db/client.js';
import { dailyActivitySummaries } from '../db/schema.js';
import { createDrizzleDataSyncService } from '../modules/dataSync/dataSyncService.js';
import { dateKeyInTimezone } from '../modules/friends/friend.policy.js';
import { createDrizzleFriendService } from '../modules/friends/friendService.js';
import {
  addDaysToDateKey,
  cleanupIntegrationUsers,
  createIntegrationDatabaseClient,
  createIntegrationUser,
  describeWithDatabase,
} from './postgresTestUtils.js';

describeWithDatabase('postgres friend and data sync integration', () => {
  let client: DatabaseClient;
  const createdUserIds: string[] = [];

  beforeAll(() => {
    client = createIntegrationDatabaseClient();
  });

  afterAll(async () => {
    await cleanupIntegrationUsers(client, createdUserIds);
  });

  it('shares partial training as recorded while keeping preferences and symptoms private', async () => {
    const owner = await createIntegrationUser(client, createdUserIds, 'partial-owner');
    const viewer = await createIntegrationUser(client, createdUserIds, 'partial-viewer');
    const friends = createDrizzleFriendService(client.db);
    const sync = createDrizzleDataSyncService(client.db, { friendService: friends });
    const invite = await friends.createInvite(owner);
    await friends.acceptInvite(viewer, invite.token);
    await friends.updateSettings(owner, viewer.id, { historyDays: 7, trainingLevel: 'detailed' });
    const now = new Date().toISOString();
    const preferences = createDefaultTrainingPreferences();
    preferences.dailyTarget = 2;
    const result = await sync.push(
      owner,
      [
        {
          mutationId: randomUUID(),
          entityId: 'preferences',
          entityType: 'training_preferences',
          operation: 'upsert',
          changedAt: now,
          payload: preferences,
        },
        {
          mutationId: randomUUID(),
          entityId: randomUUID(),
          entityType: 'training_session',
          operation: 'upsert',
          changedAt: now,
          payload: {
            presetId: 'beginner',
            startedAt: now,
            endedAt: now,
            localDate: dateKeyInTimezone(owner.timezone, new Date(now)),
            durationSeconds: 7,
            completedRepetitions: 1,
            isCompleted: false,
            feedback: 'reported',
            endReason: 'discomfort',
            plan: { contractSeconds: 1, relaxSeconds: 6, repetitions: 2 },
          },
        },
      ],
      owner.timezone,
    );
    expect(result.acceptedMutationIds).toHaveLength(2);
    const shared = await friends.getFriendData(viewer, owner.id);
    expect(shared.days.at(-1)?.training).toEqual({
      level: 'detailed',
      trainingRecorded: true,
      sessionCount: 1,
      completedSessionCount: 0,
      completedRepetitions: 1,
      totalDurationSeconds: 7,
    });
    const serialized = JSON.stringify(shared);
    for (const privateField of ['feedback', 'endReason', 'dailyTarget', 'contractSeconds'])
      expect(serialized).not.toContain(privateField);
    await friends.updateSettings(owner, viewer.id, { trainingLevel: 'summary' });
    expect((await friends.getFriendData(viewer, owner.id)).days.at(-1)?.training).toEqual({
      level: 'summary',
      trainingRecorded: true,
    });
    expect(
      (await sync.pull(owner, '0')).changes.find((change) => change.entityType === 'training_preferences')?.payload,
    ).toEqual(preferences);
  });

  it('persists friendship permissions, synced summaries, nudges, and acknowledgements', async () => {
    const owner = await createIntegrationUser(client, createdUserIds, 'friend-owner');
    const viewer = await createIntegrationUser(client, createdUserIds, 'friend-viewer');
    const friendService = createDrizzleFriendService(client.db);
    const dataSyncService = createDrizzleDataSyncService(client.db, { friendService });
    const invite = await friendService.createInvite(owner);

    await friendService.acceptInvite(viewer, invite.token);
    await friendService.updateSettings(owner, viewer.id, { historyDays: 7, trainingLevel: 'detailed' });

    const now = new Date();
    const endedAt = now.toISOString();
    const startedAt = new Date(now.getTime() - 120_000).toISOString();
    const localDate = dateKeyInTimezone(owner.timezone, now);
    const mutation: DataSyncMutation = {
      changedAt: endedAt,
      entityId: `training-${randomUUID()}`,
      entityType: 'training_session',
      mutationId: `mutation-${randomUUID()}`,
      operation: 'upsert',
      payload: {
        completedRepetitions: 12,
        feedback: 'unanswered' as const,
        endReason: 'completed' as const,
        plan: { contractSeconds: 5, relaxSeconds: 5, repetitions: 12 },
        durationSeconds: 120,
        endedAt,
        isCompleted: true,
        localDate,
        presetId: 'standard',
        startedAt,
      },
    };

    const pushed = await dataSyncService.push(owner, [mutation], owner.timezone);
    const pulled = await dataSyncService.pull(owner, '0');
    const shared = await friendService.getFriendData(viewer, owner.id);

    expect(pushed.acceptedMutationIds).toEqual([mutation.mutationId]);
    expect(pulled.changes).toHaveLength(1);
    expect(shared.historyDays).toBe(7);
    expect(shared.days.at(-1)?.training).toMatchObject({
      completedRepetitions: 12,
      completedSessionCount: 1,
      sessionCount: 1,
      level: 'detailed',
    });
    const privateOwner = await createIntegrationUser(client, createdUserIds, 'private-owner');
    await friendService.acceptInvite(viewer, (await friendService.createInvite(privateOwner)).token);
    const { friends } = await friendService.listFriends(viewer);
    expect(friends).toHaveLength(2);
    const listedOwner = friends.find((item) => item.friend.id === owner.id);
    expect(listedOwner?.dataPreview.trainingRecorded).toBe(true);
    expect((await friendService.getFriend(viewer, owner.id)).friend).toMatchObject({
      ...listedOwner,
      friendSettings: { historyDays: 7, trainingLevel: 'detailed' },
      mySettings: { trainingLevel: 'none' },
    });
    expect((await friendService.getFriend(viewer, privateOwner.id)).friend).toMatchObject({
      friend: { id: privateOwner.id },
      dataPreview: { trainingRecorded: null },
      friendSettings: { historyDays: 1, trainingLevel: 'none' },
    });
    await friendService.deleteFriend(privateOwner, viewer.id);
    await expect(friendService.getFriend(viewer, privateOwner.id)).rejects.toMatchObject({ code: 'not_found' });

    const event = await friendService.sendNudge(viewer, owner.id, { type: 'move' });
    const ack = await friendService.ackNudge(owner, event.id, 'received');
    const timeline = await friendService.listEvents(viewer, owner.id, { limit: 30 });

    expect(ack.ack.status).toBe('received');
    expect(timeline.events[0]).toMatchObject({ ack: { status: 'received' }, id: event.id });
  });

  it('preserves no bowel movement in cloud records and authorized daily summaries', async () => {
    const owner = await createIntegrationUser(client, createdUserIds, 'bowel-owner');
    const viewer = await createIntegrationUser(client, createdUserIds, 'bowel-viewer');
    const friends = createDrizzleFriendService(client.db);
    const sync = createDrizzleDataSyncService(client.db, { friendService: friends });
    const invite = await friends.createInvite(owner);
    await friends.acceptInvite(viewer, invite.token);
    await friends.updateSettings(owner, viewer.id, { historyDays: 7, habitLevel: 'detailed' });
    const now = new Date();
    const date = dateKeyInTimezone(owner.timezone, now);
    const payload = {
      date,
      bowel: 'not_today' as const,
      water: 'low' as const,
      fiber: 'medium' as const,
      movement: 'good' as const,
    };
    await sync.push(
      owner,
      [
        {
          changedAt: now.toISOString(),
          entityId: date,
          entityType: 'habit_checkin',
          mutationId: randomUUID(),
          operation: 'upsert',
          payload,
        },
      ],
      owner.timezone,
    );
    expect((await sync.pull(owner, '0')).changes[0]?.payload).toEqual(payload);
    const shared = await friends.getFriendData(viewer, owner.id);
    expect(shared.days.find((day) => day.date === date)?.habit).toMatchObject({
      level: 'detailed',
      bowel: 'not_today',
      completionCount: 4,
    });
  });

  it('moves a manual observation between daily summaries without sharing its provenance or announcing a live visit', async () => {
    const owner = await createIntegrationUser(client, createdUserIds, 'manual-owner');
    const viewer = await createIntegrationUser(client, createdUserIds, 'manual-viewer');
    const sendToUser = vi.fn().mockResolvedValue(undefined);
    const friends = createDrizzleFriendService(client.db, { pushNotificationService: { sendToUser } });
    const sync = createDrizzleDataSyncService(client.db, { friendService: friends });
    await friends.acceptInvite(viewer, (await friends.createInvite(owner)).token);
    await friends.updateSettings(owner, viewer.id, {
      historyDays: 7,
      notifyFriendOnToiletEnd: true,
      toiletLevel: 'detailed',
    });
    await friends.updateSettings(viewer, owner.id, { allowToiletEndNotificationsFromFriend: true });

    const now = new Date();
    const today = dateKeyInTimezone(owner.timezone, now);
    const yesterday = addDaysToDateKey(today, -1);
    const payload: ToiletSessionSyncPayload = {
      bleeding: true,
      discomfort: null,
      durationSeconds: null,
      endedAt: now.toISOString(),
      feeling: null,
      localDate: today,
      outcome: 'passed',
      signals: [],
      source: 'manual',
      startedAt: now.toISOString(),
      stoolColor: null,
      stoolShape: null,
      timePrecision: 'day',
    };
    const mutation: DataSyncMutation = {
      changedAt: now.toISOString(),
      entityId: randomUUID(),
      entityType: 'toilet_session',
      mutationId: randomUUID(),
      operation: 'upsert',
      payload,
    };
    const observationSummary = {
      attentionCount: 1,
      colorCounts: {},
      feelingCounts: {},
      longSessionCount: 0,
      maxDurationSeconds: null,
      medianDurationSeconds: null,
      sessionCount: 1,
      shapeCounts: {},
      signalCounts: {},
      totalDurationSeconds: null,
    };
    const emptySummary = {
      ...observationSummary,
      attentionCount: 0,
      maxDurationSeconds: 0,
      medianDurationSeconds: 0,
      sessionCount: 0,
      totalDurationSeconds: 0,
    };
    await sync.push(owner, [mutation], owner.timezone);
    const firstPull = await sync.pull(owner, '0');
    expect(firstPull.changes.map((change) => change.payload)).toEqual([payload]);
    const sharedBefore = await friends.getFriendData(viewer, owner.id);
    expect(JSON.stringify(sharedBefore)).not.toMatch(/"(?:source|timePrecision)":/);
    expect(sharedBefore.days.find((day) => day.date === today)?.toilet).toEqual({
      ...observationSummary,
      level: 'detailed',
      toiletRecorded: true,
    });

    const yesterdayAnchor = new Date(now.getTime() - 86_400_000).toISOString();
    const moved = { ...payload, localDate: yesterday, startedAt: yesterdayAnchor, endedAt: yesterdayAnchor };
    await sync.push(owner, [{ ...mutation, mutationId: randomUUID(), payload: moved }], owner.timezone);
    expect((await sync.pull(owner, firstPull.nextCursor)).changes.map((change) => change.payload)).toEqual([moved]);
    const ownDays = await client.db
      .select({ summary: dailyActivitySummaries.summary })
      .from(dailyActivitySummaries)
      .where(eq(dailyActivitySummaries.userId, owner.id));
    const sharedAfter = await friends.getFriendData(viewer, owner.id);
    for (const [date, summary] of [
      [yesterday, observationSummary],
      [today, emptySummary],
    ] as const) {
      expect(ownDays.find((row) => row.summary.date === date)?.summary.toilet).toEqual(summary);
      expect(sharedAfter.days.find((day) => day.date === date)?.toilet).toEqual({
        ...summary,
        level: 'detailed',
        toiletRecorded: summary.sessionCount === 1,
      });
    }

    // A manual entry can also have a known duration and an end time eligible for a live notification.
    const timedManual = {
      ...payload,
      durationSeconds: 60,
      startedAt: new Date(now.getTime() - 60_000).toISOString(),
      timePrecision: 'minute' as const,
    };
    const timedResult = await sync.push(
      owner,
      [{ ...mutation, entityId: randomUUID(), mutationId: randomUUID(), payload: timedManual }],
      owner.timezone,
    );
    expect(timedResult.changes.map((change) => change.payload)).toEqual([timedManual]);
    expect((await friends.listEvents(viewer, owner.id, { limit: 30 })).events).toEqual([]);
    expect(sendToUser).not.toHaveBeenCalled();
  });

  it('keeps one shared event, notification, and daily record when an acknowledged write is replayed', async () => {
    const owner = await createIntegrationUser(client, createdUserIds, 'replay-owner');
    const viewer = await createIntegrationUser(client, createdUserIds, 'replay-viewer');
    const sendToUser = vi.fn().mockResolvedValue(undefined);
    const friends = createDrizzleFriendService(client.db, { pushNotificationService: { sendToUser } });
    const sync = createDrizzleDataSyncService(client.db, { friendService: friends });
    await friends.acceptInvite(viewer, (await friends.createInvite(owner)).token);
    await friends.updateSettings(owner, viewer.id, {
      historyDays: 7,
      notifyFriendOnToiletEnd: true,
      toiletLevel: 'detailed',
    });
    await friends.updateSettings(viewer, owner.id, { allowToiletEndNotificationsFromFriend: true });

    const now = new Date();
    const date = dateKeyInTimezone(owner.timezone, now);
    const payload: ToiletSessionSyncPayload = {
      bleeding: false,
      discomfort: false,
      durationSeconds: 601,
      endedAt: now.toISOString(),
      startedAt: new Date(now.getTime() - 601_000).toISOString(),
      localDate: date,
      feeling: 'normal',
      stoolColor: null,
      stoolShape: null,
      signals: [],
    };
    const mutation: DataSyncMutation = {
      changedAt: payload.endedAt,
      entityId: randomUUID(),
      entityType: 'toilet_session',
      mutationId: randomUUID(),
      operation: 'upsert',
      payload,
    };
    const first = await sync.push(owner, [mutation], owner.timezone);
    expect(await sync.push(owner, [mutation], owner.timezone)).toEqual(first);

    expect((await sync.pull(owner, '0')).changes).toEqual(first.changes);
    expect(sendToUser).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ userId: viewer.id }));
    expect((await friends.listEvents(viewer, owner.id, { limit: 30 })).events).toMatchObject([
      { kind: 'toilet_finished' },
    ]);
    const shared = await friends.getFriendData(viewer, owner.id);
    // This older timer payload used to preselect “normal” without an explicit choice.
    expect(shared.days.find((day) => day.date === date)?.toilet).toHaveProperty('feelingCounts', {});
    expect(shared.days.find((day) => day.date === date)?.toilet).toMatchObject({
      level: 'detailed',
      longSessionCount: 1,
      maxDurationSeconds: 601,
      medianDurationSeconds: 601,
      sessionCount: 1,
      totalDurationSeconds: 601,
    });
  });
});
