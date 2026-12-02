import { commitLocalMutation, type LocalMutationOptions } from '../localMutation';
import {
  isToiletStoolColor,
  isToiletStoolShape,
  MAX_CUSTOM_TOILET_SIGNAL_PRESETS,
  normalizeToiletSignalLabel,
  normalizeToiletSignals,
  sameToiletRecordFields,
} from '../../features/toilet/toiletRecordLogic';
import { type ToiletFeeling, type ToiletSession, type ToiletSignalPreset } from '../../features/toilet/toiletTypes';
import { validateCorrectedTimerEnd } from '../../features/toilet/timerEndCorrection';
import { getLocalDateKey } from '../../features/habits/habitLogic';
import { rebuildDailySummaries, rebuildDailySummary } from '../../features/data/dailyData';
import { enqueueDataMutation } from '../dataSyncOutbox';
import { getActiveLocalProfileId } from '../localDataProfile';
import { initializeDatabase } from '../db';
import { normalizePageSize, type Page } from '../pagination';
import { toiletSessionPageSql } from './pageQueries';

type ToiletSessionRow = {
  bleeding: number | null;
  discomfort: number | null;
  duration_seconds: number | null;
  ended_at: string;
  feeling: string | null;
  source: ToiletSession['source'] | null;
  time_precision: ToiletSession['timePrecision'];
  local_date: string | null;
  outcome: ToiletSession['outcome'];
  id: string;
  signals_json: string | null;
  started_at: string;
  stool_color: string | null;
  stool_shape: string | null;
};

type ToiletSignalPresetRow = {
  created_at: string;
  id: string;
  label: string;
  updated_at: string;
};

const toiletFeelings = new Set<ToiletFeeling>(['smooth', 'normal', 'difficult']);

export type ToiletSessionCursor = {
  endedAt: string;
  id: string;
};

export type ToiletSessionPageOptions = {
  cursor?: ToiletSessionCursor;
  fromDateTime?: string;
  limit?: number;
  toDateTimeExclusive?: string;
};

export type InsertToiletSessionOptions = LocalMutationOptions & { completedTimerId?: string };
export type EditToiletSessionOptions = LocalMutationOptions & { original?: ToiletSession; correctTimerEnd?: boolean };
export class ToiletRecordChangedError extends Error {
  constructor() {
    super('这条记录在别处改动过了。重新读取后，再决定要改什么。');
  }
}

export async function insertToiletSession(session: ToiletSession, options: InsertToiletSessionOptions = {}) {
  return commitLocalMutation(options, async (db, profileId) => {
    // 手表结束也与事实一起写入完成标记，防止清理 KV 前手机再次生成草稿。
    if (options.completedTimerId) {
      await db.runAsync(
        `INSERT INTO toilet_record_drafts (id, profile_id, started_at, ended_at, state, record_json, updated_at)
         VALUES ($id, $profileId, $startedAt, $endedAt, 'saved', NULL, $now);`,
        {
          $id: options.completedTimerId,
          $profileId: profileId,
          $startedAt: session.startedAt,
          $endedAt: session.endedAt,
          $now: new Date().toISOString(),
        },
      );
    }
    await insertToiletSessionRow(db, profileId, session);
  });
}

/** 调用方负责事务，供正式保存和草稿完成共享事实、outbox、汇总的提交边界。 */
export async function insertToiletSessionRow(
  db: Awaited<ReturnType<typeof initializeDatabase>>,
  profileId: string,
  session: ToiletSession,
) {
  const localDate = session.localDate ?? getLocalDateKey(new Date(session.endedAt));
  const updatedAt = new Date().toISOString();

  await db.runAsync(
    `
      INSERT INTO toilet_sessions (
        id,
        started_at,
        ended_at,
        duration_seconds,
        feeling,
        outcome,
        source,
        time_precision,
        discomfort,
        bleeding,
        stool_shape,
        stool_color,
        signals_json,
        profile_id,
        local_date,
        updated_at
      ) VALUES (
        $id,
        $startedAt,
        $endedAt,
        $durationSeconds,
        $feeling,
        $outcome,
        $source,
        $timePrecision,
        $discomfort,
        $bleeding,
        $stoolShape,
        $stoolColor,
        $signalsJson,
        $profileId,
        $localDate,
        $updatedAt
      );
    `,
    {
      $bleeding: session.bleeding === null ? null : Number(session.bleeding),
      $discomfort: session.discomfort === null ? null : Number(session.discomfort),
      $durationSeconds: session.durationSeconds,
      $endedAt: session.endedAt,
      $feeling: session.feeling,
      $outcome: session.outcome ?? null,
      $id: session.id,
      $localDate: localDate,
      $profileId: profileId,
      $signalsJson: JSON.stringify(normalizeToiletSignals(session.signals)),
      $startedAt: session.startedAt,
      $timePrecision: session.timePrecision ?? 'minute',
      $source: session.source ?? null,
      $stoolColor: session.stoolColor ?? null,
      $stoolShape: session.stoolShape ?? null,
      $updatedAt: updatedAt,
    },
  );
  await enqueueDataMutation(
    {
      entityId: session.id,
      entityType: 'toilet_session',
      operation: 'upsert',
      payload: toSyncPayload(session, localDate),
    },
    db,
    profileId,
  );
  await rebuildDailySummary(localDate, db, profileId);
}

export async function updateToiletSession(
  session: ToiletSession,
  options: EditToiletSessionOptions = {},
): Promise<void> {
  await commitLocalMutation(options, async (db, profileId) => {
    const existing = await readSessionRow(db, profileId, session.id, options.original);
    if (!existing) throw new Error('这条记录已经不在了。');
    const previousDate = existing.local_date ?? getLocalDateKey(new Date(existing.ended_at));
    const source = existing.source ?? (session.source === 'timer' ? 'timer' : undefined);
    const correctTimerEnd = Boolean(options.correctTimerEnd && source !== 'manual');
    const endedAt = source === 'manual' || correctTimerEnd ? session.endedAt : existing.ended_at;
    if (source !== 'manual' && (correctTimerEnd || session.durationSeconds !== existing.duration_seconds))
      validateCorrectedTimerEnd(existing.started_at, endedAt, session.durationSeconds);
    const startedAt = source === 'manual' ? endedAt : existing.started_at;
    const localDate =
      (source === 'manual' || correctTimerEnd) && session.localDate
        ? session.localDate
        : endedAt === existing.ended_at
          ? previousDate
          : getLocalDateKey(new Date(endedAt));
    const timePrecision = source === 'manual' ? (session.timePrecision ?? 'minute') : 'minute';
    const result = await db.runAsync(
      `
      UPDATE toilet_sessions
      SET
        started_at = $startedAt,
        ended_at = $endedAt,
        duration_seconds = $durationSeconds,
        feeling = $feeling,
        outcome = $outcome,
        source = $source,
        time_precision = $timePrecision,
        discomfort = $discomfort,
        bleeding = $bleeding,
        stool_shape = $stoolShape,
        stool_color = $stoolColor,
        signals_json = $signalsJson,
        local_date = $localDate,
        updated_at = $updatedAt
      WHERE id = $id AND profile_id = $profileId AND deleted_at IS NULL;
    `,
      {
        $bleeding: session.bleeding === null ? null : Number(session.bleeding),
        $discomfort: session.discomfort === null ? null : Number(session.discomfort),
        $startedAt: startedAt,
        $endedAt: endedAt,
        $timePrecision: timePrecision,
        $source: source ?? null,
        $durationSeconds: session.durationSeconds,
        $feeling: session.feeling,
        $outcome: session.outcome ?? null,
        $id: session.id,
        $localDate: localDate,
        $profileId: profileId,
        $signalsJson: JSON.stringify(normalizeToiletSignals(session.signals)),
        $stoolColor: session.stoolColor ?? null,
        $stoolShape: session.stoolShape ?? null,
        $updatedAt: new Date().toISOString(),
      },
    );
    if (result.changes === 0) throw new Error('未找到需要更新的如厕记录');
    await enqueueDataMutation(
      {
        entityId: session.id,
        entityType: 'toilet_session',
        operation: 'upsert',
        payload: toSyncPayload({ ...session, source, timePrecision, startedAt, endedAt }, localDate),
      },
      db,
      profileId,
    );
    await rebuildDailySummaries([previousDate, localDate], db, profileId);
  });
}

export async function deleteToiletSession(id: string, options: EditToiletSessionOptions = {}): Promise<void> {
  await commitLocalMutation(options, async (db, profileId) => {
    const row = await readSessionRow(db, profileId, id, options.original);
    if (!row) throw new Error('这条记录已经不在了。');
    const localDate = row.local_date ?? getLocalDateKey(new Date(row.ended_at));
    const result = await db.runAsync(
      'UPDATE toilet_sessions SET deleted_at = $now, updated_at = $now WHERE id = $id AND profile_id = $profileId AND deleted_at IS NULL;',
      { $id: id, $now: new Date().toISOString(), $profileId: profileId },
    );
    if (result.changes === 0) throw new Error('未找到需要删除的如厕记录');
    await enqueueDataMutation(
      { entityId: id, entityType: 'toilet_session', operation: 'delete', payload: null },
      db,
      profileId,
    );
    await rebuildDailySummary(localDate, db, profileId);
  });
}

export async function getToiletSession(id: string): Promise<ToiletSession | null> {
  const db = await initializeDatabase();
  const profileId = await getActiveLocalProfileId();
  const row = await readSessionRow(db, profileId, id);
  return row ? rowToToiletSession(row) : null;
}

async function readSessionRow(
  db: Awaited<ReturnType<typeof initializeDatabase>>,
  profileId: string,
  id: string,
  original?: ToiletSession,
) {
  const row = await db.getFirstAsync<ToiletSessionRow>(
    `
      SELECT
        id,
        local_date,
        started_at,
        ended_at,
        duration_seconds,
        feeling,
        outcome,
        source,
        time_precision,
        discomfort,
        bleeding,
        stool_shape,
        stool_color,
        signals_json
      FROM toilet_sessions
      WHERE id = $id AND profile_id = $profileId AND deleted_at IS NULL;
    `,
    { $id: id, $profileId: profileId },
  );

  if (original) {
    const current = row && rowToToiletSession(row);
    if (
      !current ||
      current.id !== original.id ||
      current.startedAt !== original.startedAt ||
      current.endedAt !== original.endedAt ||
      current.source !== original.source ||
      (current.timePrecision ?? 'minute') !== (original.timePrecision ?? 'minute') ||
      (original.localDate !== undefined && current.localDate !== original.localDate) ||
      !sameToiletRecordFields(current, original)
    )
      throw new ToiletRecordChangedError();
  }
  return row;
}

export async function listToiletSignalPresets(): Promise<ToiletSignalPreset[]> {
  const db = await initializeDatabase();
  const profileId = await getActiveLocalProfileId();
  const rows = await db.getAllAsync<ToiletSignalPresetRow>(
    `
      SELECT id, label, created_at, updated_at
      FROM toilet_signal_presets
      WHERE profile_id = $profileId AND deleted_at IS NULL
      ORDER BY updated_at DESC, created_at DESC;
    `,
    { $profileId: profileId },
  );

  return rows.map(rowToToiletSignalPreset);
}

export async function createToiletSignalPreset(label: string): Promise<ToiletSignalPreset> {
  const normalizedLabel = normalizeToiletSignalLabel(label);
  if (!normalizedLabel) throw new Error('请输入自定义小信号');

  const result = await commitLocalMutation({}, async (db, profileId) => {
    const existing = await db.getFirstAsync<ToiletSignalPresetRow & { deleted_at: string | null }>(
      `
      SELECT id, label, created_at, updated_at, deleted_at
      FROM toilet_signal_presets
      WHERE profile_id = $profileId AND label = $label COLLATE NOCASE;
    `,
      { $label: normalizedLabel, $profileId: profileId },
    );
    if (existing && !existing.deleted_at) return rowToToiletSignalPreset(existing);

    const countRow = await db.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) AS count FROM toilet_signal_presets WHERE profile_id = $profileId AND deleted_at IS NULL;',
      { $profileId: profileId },
    );
    if ((countRow?.count ?? 0) >= MAX_CUSTOM_TOILET_SIGNAL_PRESETS) {
      throw new Error(`最多保留 ${MAX_CUSTOM_TOILET_SIGNAL_PRESETS} 个自定义常用项`);
    }

    const now = new Date().toISOString();
    const preset: ToiletSignalPreset = {
      createdAt: existing?.created_at ?? now,
      id: existing?.id ?? createToiletSignalPresetId(),
      label: existing?.label ?? normalizedLabel,
      updatedAt: now,
    };
    await db.runAsync(
      `
      INSERT INTO toilet_signal_presets (profile_id, id, label, created_at, updated_at)
      VALUES ($profileId, $id, $label, $createdAt, $updatedAt)
      ON CONFLICT(profile_id, id) DO UPDATE SET updated_at = excluded.updated_at, deleted_at = NULL;
    `,
      {
        $createdAt: preset.createdAt,
        $id: preset.id,
        $label: preset.label,
        $profileId: profileId,
        $updatedAt: preset.updatedAt,
      },
    );
    await enqueueDataMutation(
      {
        entityId: preset.id,
        entityType: 'toilet_signal_preset',
        operation: 'upsert',
        payload: { createdAt: preset.createdAt, label: preset.label },
      },
      db,
      profileId,
    );
    return preset;
  });
  if (result.status === 'duplicate') throw new Error('常用项保存未完成，请重试。');
  return result.value;
}

export async function deleteToiletSignalPreset(id: string, options: LocalMutationOptions = {}): Promise<void> {
  const now = new Date().toISOString();
  await commitLocalMutation(options, async (db, profileId) => {
    const result = await db.runAsync(
      'UPDATE toilet_signal_presets SET deleted_at = $now, updated_at = $now WHERE id = $id AND profile_id = $profileId AND deleted_at IS NULL;',
      { $id: id, $now: now, $profileId: profileId },
    );
    if (!result.changes) return;
    await enqueueDataMutation(
      { entityId: id, entityType: 'toilet_signal_preset', operation: 'delete', payload: null },
      db,
      profileId,
    );
  });
}

export async function listToiletSessionsPage(
  options: ToiletSessionPageOptions = {},
): Promise<Page<ToiletSession, ToiletSessionCursor>> {
  const db = await initializeDatabase();
  const limit = normalizePageSize(options.limit);
  const rows = await db.getAllAsync<ToiletSessionRow>(toiletSessionPageSql, {
    $cursorEndedAt: options.cursor?.endedAt ?? null,
    $cursorId: options.cursor?.id ?? null,
    $fromDateTime: options.fromDateTime ?? null,
    $queryLimit: limit + 1,
    $toDateTimeExclusive: options.toDateTimeExclusive ?? null,
  });
  const pageRows = rows.slice(0, limit);
  const lastRow = pageRows.at(-1);

  return {
    items: pageRows.map(rowToToiletSession).filter((session): session is ToiletSession => Boolean(session)),
    nextCursor:
      rows.length > limit && lastRow
        ? {
            endedAt: lastRow.ended_at,
            id: lastRow.id,
          }
        : null,
  };
}

function rowToToiletSession(row: ToiletSessionRow): ToiletSession | null {
  if (row.feeling !== null && !toiletFeelings.has(row.feeling as ToiletFeeling)) {
    return null;
  }

  return {
    bleeding: row.bleeding === null ? null : Boolean(row.bleeding),
    discomfort: row.discomfort === null ? null : Boolean(row.discomfort),
    durationSeconds: row.duration_seconds,
    endedAt: row.ended_at,
    feeling: row.feeling as ToiletFeeling | null,
    outcome: row.outcome ?? null,
    source: row.source ?? undefined,
    timePrecision: row.time_precision ?? 'minute',
    localDate: row.local_date ?? undefined,
    id: row.id,
    signals: parseToiletSignals(row.signals_json),
    startedAt: row.started_at,
    stoolColor: isToiletStoolColor(row.stool_color) ? row.stool_color : null,
    stoolShape: isToiletStoolShape(row.stool_shape) ? row.stool_shape : null,
  };
}

function parseToiletSignals(value: string | null): ToiletSession['signals'] {
  if (!value) return [];

  try {
    return normalizeToiletSignals(JSON.parse(value));
  } catch {
    return [];
  }
}

function rowToToiletSignalPreset(row: ToiletSignalPresetRow): ToiletSignalPreset {
  return {
    createdAt: row.created_at,
    id: row.id,
    label: row.label,
    updatedAt: row.updated_at,
  };
}

function createToiletSignalPresetId(): string {
  return `signal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function toSyncPayload(session: ToiletSession, localDate: string) {
  return {
    bleeding: session.bleeding,
    discomfort: session.discomfort,
    durationSeconds: session.durationSeconds,
    endedAt: session.endedAt,
    feeling: session.feeling,
    outcome: session.outcome ?? null,
    source: session.source,
    timePrecision: session.timePrecision ?? 'minute',
    localDate,
    signals: normalizeToiletSignals(session.signals),
    startedAt: session.startedAt,
    stoolColor: session.stoolColor ?? null,
    stoolShape: session.stoolShape ?? null,
  };
}
