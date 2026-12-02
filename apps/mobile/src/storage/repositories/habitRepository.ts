import { commitLocalMutation, PermanentMutationError, type LocalMutationOptions } from '../localMutation';
import { isBowelStatus, isHabitLevel } from '../../features/habits/habitLogic';
import { type HabitCheckIn, type HabitKey, type HabitRecordLevel } from '../../features/habits/habitTypes';
import { rebuildDailySummary } from '../../features/data/dailyData';
import { enqueueDataMutation } from '../dataSyncOutbox';
import { initializeDatabase } from '../db';
import { normalizePageSize, type Page } from '../pagination';
import { getHabitCheckInPageSql } from './pageQueries';

type HabitCheckInRow = {
  bowel: string | null;
  date: string;
  fiber: string | null;
  movement: string | null;
  updated_at: string;
  watch_versions: string;
  deleted_at: string | null;
  water: string | null;
};

export type HabitCheckInPageOptions = {
  cursor?: string;
  fromDate?: string;
  includeCleared?: boolean;
  limit?: number;
  toDateExclusive?: string;
};

export type HabitMutationOptions = LocalMutationOptions & {
  watchPrecondition?: { empty: true; recordVersion?: string; fieldVersion?: string } | { recordVersion: string };
};

export async function saveHabitLevel(
  date: string,
  key: HabitKey,
  level: HabitRecordLevel | null,
  options: HabitMutationOptions = {},
) {
  if (level === 'not_today' && key !== 'bowel') throw new Error('今日未排便仅适用于排便记录。');
  return commitLocalMutation(options, async (db, profileId) => {
    const row = await db.getFirstAsync<HabitCheckInRow>(
      'SELECT * FROM habit_checkins WHERE profile_id = $profileId AND date = $date;',
      { $profileId: profileId, $date: date },
    );
    const previous = row ? rowToHabitCheckIn(row) : null;
    // Check the watch snapshot inside the same SQLite transaction as the write and receipt.
    const guard = options.watchPrecondition;
    if (guard) {
      const fieldVersion = previous?.watchVersions?.[key] ?? 'empty';
      const dayVersion = previous?.updatedAt ?? 'empty';
      let matches: boolean;
      if ('empty' in guard) {
        // Older clients supplied just the day version, or no version at all.
        const unchanged =
          guard.fieldVersion !== undefined
            ? guard.fieldVersion === fieldVersion
            : guard.recordVersion !== undefined
              ? guard.recordVersion === dayVersion
              : fieldVersion === 'empty';
        matches = previous?.[key] == null && unchanged;
      } else matches = previous?.[key] != null && guard.recordVersion === dayVersion;
      if (!matches) throw new PermanentMutationError('手机上的小账本已更新。已保留新记录，请同步后再查看。');
    }
    const lastUpdate = previous ? Date.parse(previous.updatedAt) : 0;
    const updatedAt = new Date(Math.max(Date.now(), Number.isFinite(lastUpdate) ? lastUpdate + 1 : 0)).toISOString();
    const checkIn: HabitCheckIn = {
      ...(previous ?? { date, water: null, fiber: null, movement: null, bowel: null }),
      [key]: level,
      updatedAt,
    };
    await db.runAsync(
      `
      INSERT INTO habit_checkins (
        profile_id,
        date,
        water,
        fiber,
        movement,
        bowel,
        updated_at
      ) VALUES (
        $profileId,
        $date,
        $water,
        $fiber,
        $movement,
        $bowel,
        $updatedAt
      )
      ON CONFLICT(profile_id, date) DO UPDATE SET
        water = excluded.water,
        fiber = excluded.fiber,
        movement = excluded.movement,
        bowel = excluded.bowel,
        updated_at = excluded.updated_at,
        deleted_at = NULL;
    `,
      {
        $bowel: checkIn.bowel,
        $date: checkIn.date,
        $fiber: checkIn.fiber,
        $movement: checkIn.movement,
        $profileId: profileId,
        $updatedAt: checkIn.updatedAt,
        $water: checkIn.water,
      },
    );
    await enqueueDataMutation(
      {
        entityId: checkIn.date,
        entityType: 'habit_checkin',
        operation: 'upsert',
        payload: {
          bowel: checkIn.bowel,
          date: checkIn.date,
          fiber: checkIn.fiber,
          movement: checkIn.movement,
          water: checkIn.water,
        },
      },
      db,
      profileId,
    );
    await rebuildDailySummary(checkIn.date, db, profileId);
    const saved = await db.getFirstAsync<HabitCheckInRow>(
      'SELECT * FROM habit_checkins WHERE profile_id = $profileId AND date = $date',
      { $profileId: profileId, $date: date },
    );
    if (!saved) throw new Error('无法确认小账本已保存。');
    return rowToHabitCheckIn(saved);
  });
}

export async function listHabitCheckInsPage(
  options: HabitCheckInPageOptions = {},
): Promise<Page<HabitCheckIn, string>> {
  const db = await initializeDatabase();
  const limit = normalizePageSize(options.limit);
  const rows = await db.getAllAsync<HabitCheckInRow>(getHabitCheckInPageSql(options.includeCleared), {
    $cursorDate: options.cursor ?? null,
    $fromDate: options.fromDate ?? null,
    $queryLimit: limit + 1,
    $toDateExclusive: options.toDateExclusive ?? null,
  });
  const pageRows = rows.slice(0, limit);

  return {
    items: pageRows.map(rowToHabitCheckIn),
    nextCursor: rows.length > limit ? (pageRows.at(-1)?.date ?? null) : null,
  };
}

function rowToHabitCheckIn(row: HabitCheckInRow): HabitCheckIn {
  return {
    watchVersions: Object.fromEntries(
      Object.entries(JSON.parse(row.watch_versions) as Record<string, string | null>).filter(
        (entry): entry is [string, string] => entry[1] !== null,
      ),
    ),
    bowel: !row.deleted_at && isBowelStatus(row.bowel) ? row.bowel : null,
    date: row.date,
    fiber: !row.deleted_at && isHabitLevel(row.fiber) ? row.fiber : null,
    movement: !row.deleted_at && isHabitLevel(row.movement) ? row.movement : null,
    updatedAt: row.updated_at,
    water: !row.deleted_at && isHabitLevel(row.water) ? row.water : null,
  };
}
