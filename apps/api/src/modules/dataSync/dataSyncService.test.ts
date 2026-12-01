import { describe, expect, it, vi } from 'vitest';

import type { DataSyncMutation } from '@xiaotidu/contracts';

import type { FriendService } from '../friends/friendService.js';
import { mockCurrentUser } from '../users/userTypes.js';
import { createMockDataSyncService, expirationForLocalDate } from './dataSyncService.js';

const mutation: DataSyncMutation = {
  changedAt: '2026-07-21T08:00:00.000Z',
  entityId: '2026-07-21',
  entityType: 'habit_checkin',
  mutationId: 'mutation-1',
  operation: 'upsert',
  payload: {
    bowel: 'good',
    date: '2026-07-21',
    fiber: 'medium',
    movement: 'good',
    water: 'low',
  },
};

describe('data sync service', () => {
  it('expires a local date after 90 calendar days in its recording time zone', () => {
    expect(expirationForLocalDate('2026-07-21', 'Asia/Shanghai').toISOString()).toBe('2026-10-18T16:00:00.000Z');
    expect(expirationForLocalDate('2026-07-21', 'Unknown/Zone').toISOString()).toBe('2026-10-19T00:00:00.000Z');
  });

  it('expires at the first instant of the local day when midnight is skipped or repeated', () => {
    expect(expirationForLocalDate('2026-06-08', 'America/Santiago').toISOString()).toBe('2026-09-06T04:00:00.000Z');
    expect(expirationForLocalDate('2026-08-03', 'America/Havana').toISOString()).toBe('2026-11-01T04:00:00.000Z');
  });

  it('accepts a mutation idempotently and preserves its original server version', async () => {
    const service = createMockDataSyncService();
    const first = await service.push(mockCurrentUser, [mutation], 'Asia/Shanghai');
    const duplicate = await service.push(
      mockCurrentUser,
      [{ ...mutation, changedAt: '2026-07-21T09:00:00.000Z' }],
      'Asia/Shanghai',
    );
    const pulled = await service.pull(mockCurrentUser, '0');

    expect(first.acceptedMutationIds).toEqual(['mutation-1']);
    expect(duplicate.changes).toEqual(first.changes);
    expect(pulled.changes).toEqual(first.changes);
  });

  it('orders latest accepted mutations and isolates users', async () => {
    const service = createMockDataSyncService();
    const otherUser = {
      ...mockCurrentUser,
      appleUserId: 'mock-other',
      id: '00000000-0000-4000-8000-000000000002',
    };
    await service.push(mockCurrentUser, [mutation], 'Asia/Shanghai');
    await service.push(
      mockCurrentUser,
      [
        {
          ...mutation,
          mutationId: 'mutation-2',
          payload: { ...mutation.payload, water: 'good' },
        },
      ],
      'Asia/Shanghai',
    );

    const pulled = await service.pull(mockCurrentUser, '0');
    const isolated = await service.pull(otherUser, '0');
    expect(pulled.changes.map((change) => change.version)).toEqual([1, 2]);
    expect(pulled.changes.at(-1)?.payload).toMatchObject({ water: 'good' });
    expect(isolated.changes).toEqual([]);
  });

  it('replays the idempotent toilet hook so a failed post-commit event can recover', async () => {
    const recordToiletFinished = vi.fn().mockResolvedValue(undefined);
    const friendService = { recordToiletFinished } as unknown as FriendService;
    const service = createMockDataSyncService({ friendService });
    const toiletMutation: DataSyncMutation = {
      changedAt: '2026-07-21T08:10:00.000Z',
      entityId: 'toilet-1',
      entityType: 'toilet_session',
      mutationId: 'toilet-mutation-1',
      operation: 'upsert',
      payload: {
        bleeding: false,
        discomfort: false,
        durationSeconds: 480,
        endedAt: '2026-07-21T08:08:00.000Z',
        feeling: 'normal',
        localDate: '2026-07-21',
        signals: [],
        startedAt: '2026-07-21T08:00:00.000Z',
        stoolColor: null,
        stoolShape: null,
      },
    };

    await service.push(mockCurrentUser, [toiletMutation], 'Asia/Shanghai');
    await service.push(mockCurrentUser, [toiletMutation], 'Asia/Shanghai');

    expect(recordToiletFinished).toHaveBeenCalledTimes(2);
    expect(recordToiletFinished).toHaveBeenNthCalledWith(2, mockCurrentUser, {
      durationSeconds: 480,
      endedAt: '2026-07-21T08:08:00.000Z',
      sourceEntityId: 'toilet-1',
    });
  });
  it('syncs manual observations without sending timer notifications, including on replay', async () => {
    const recordToiletFinished = vi.fn();
    const service = createMockDataSyncService({ friendService: { recordToiletFinished } as unknown as FriendService });
    const manual: DataSyncMutation = {
      ...mutation,
      entityType: 'toilet_session',
      entityId: 'manual-visit',
      operation: 'upsert',
      payload: {
        bleeding: true,
        discomfort: null,
        durationSeconds: 95,
        feeling: null,
        source: 'manual',
        outcome: 'not_passed',
        endedAt: mutation.changedAt,
        startedAt: mutation.changedAt,
        localDate: '2026-07-21',
        signals: [],
        stoolShape: null,
        stoolColor: null,
      },
    };
    await service.push(mockCurrentUser, [manual], 'Asia/Shanghai');
    await service.push(mockCurrentUser, [manual], 'Asia/Shanghai');
    expect((await service.pull(mockCurrentUser, '0')).changes[0]?.payload).toEqual(manual.payload);
    expect(recordToiletFinished).not.toHaveBeenCalled();
  });
});
