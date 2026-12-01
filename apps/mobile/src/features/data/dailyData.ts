import { buildDailyActivitySummary, toDailyHabitLevel, type DailyActivitySummary } from '@xiaotidu/contracts';

import { initializeDatabase } from '../../storage/db';
import { buildLocalDateRange } from '../../storage/dateRange';
import { getActiveLocalProfileId } from '../../storage/localDataProfile';
import type { ToiletSession } from '../toilet/toiletTypes';
import type { TrainingSession } from '../training/trainingTypes';

type CountMap = Record<string, number>;

export type DailyDataDetails = {
  summary: DailyActivitySummary;
  toiletSessions: ToiletSession[];
  trainingSessions: TrainingSession[];
};

export async function rebuildRecentDailySummaries(days = 90, now = new Date()) {
  const range = buildLocalDateRange(days, now);
  const dates = Array.from({ length: days }, (_, index) => {
    const date = new Date(now);
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() - (days - 1 - index));
    return formatLocalDate(date);
  });
  const db = await initializeDatabase();
  const profileId = await getActiveLocalProfileId();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM daily_activity_summaries WHERE profile_id = $profileId AND date < $fromDate;', {
      $fromDate: range.fromDate,
      $profileId: profileId,
    });
    for (const date of dates) await rebuildDailySummary(date, db, profileId);
  });
}

export async function rebuildDailySummary(
  date: string,
  database?: Awaited<ReturnType<typeof initializeDatabase>>,
  providedProfileId?: string,
) {
  const db = database ?? (await initializeDatabase());
  const profileId = providedProfileId ?? (await getActiveLocalProfileId());
  const [trainingRows, habit, toiletRows] = await Promise.all([
    db.getAllAsync<TrainingRow>(
      `SELECT * FROM training_sessions WHERE profile_id = $profileId AND local_date = $date AND deleted_at IS NULL;`,
      { $date: date, $profileId: profileId },
    ),
    db.getFirstAsync<HabitRow>(
      `SELECT * FROM habit_checkins WHERE profile_id = $profileId AND date = $date AND deleted_at IS NULL;`,
      { $date: date, $profileId: profileId },
    ),
    db.getAllAsync<ToiletRow>(
      `SELECT * FROM toilet_sessions WHERE profile_id = $profileId AND local_date = $date AND deleted_at IS NULL;`,
      { $date: date, $profileId: profileId },
    ),
  ]);
  const summary = buildDailyActivitySummary(
    date,
    trainingRows.map((row) => ({
      completedRepetitions: row.completed_repetitions,
      durationSeconds: row.duration_seconds,
      isCompleted: Boolean(row.is_completed),
    })),
    habit,
    toiletRows.map(rowToToiletSession),
  );
  await db.runAsync(
    `
      INSERT INTO daily_activity_summaries (
        profile_id, date,
        training_session_count, training_completed_count, training_total_duration_seconds, training_completed_repetitions,
        habit_water, habit_fiber, habit_movement, habit_bowel, habit_completion_count,
        toilet_session_count, toilet_total_duration_seconds, toilet_median_duration_seconds, toilet_max_duration_seconds,
        toilet_long_session_count, toilet_attention_count, toilet_feeling_counts_json,
        toilet_shape_counts_json, toilet_color_counts_json, toilet_signal_counts_json, computed_at
      ) VALUES (
        $profileId, $date,
        $trainingSessionCount, $trainingCompletedCount, $trainingTotalDurationSeconds, $trainingCompletedRepetitions,
        $habitWater, $habitFiber, $habitMovement, $habitBowel, $habitCompletionCount,
        $toiletSessionCount, $toiletTotalDurationSeconds, $toiletMedianDurationSeconds, $toiletMaxDurationSeconds,
        $toiletLongSessionCount, $toiletAttentionCount, $toiletFeelingCountsJson,
        $toiletShapeCountsJson, $toiletColorCountsJson, $toiletSignalCountsJson, $computedAt
      )
      ON CONFLICT(profile_id, date) DO UPDATE SET
        training_session_count = excluded.training_session_count,
        training_completed_count = excluded.training_completed_count,
        training_total_duration_seconds = excluded.training_total_duration_seconds,
        training_completed_repetitions = excluded.training_completed_repetitions,
        habit_water = excluded.habit_water,
        habit_fiber = excluded.habit_fiber,
        habit_movement = excluded.habit_movement,
        habit_bowel = excluded.habit_bowel,
        habit_completion_count = excluded.habit_completion_count,
        toilet_session_count = excluded.toilet_session_count,
        toilet_total_duration_seconds = excluded.toilet_total_duration_seconds,
        toilet_median_duration_seconds = excluded.toilet_median_duration_seconds,
        toilet_max_duration_seconds = excluded.toilet_max_duration_seconds,
        toilet_long_session_count = excluded.toilet_long_session_count,
        toilet_attention_count = excluded.toilet_attention_count,
        toilet_feeling_counts_json = excluded.toilet_feeling_counts_json,
        toilet_shape_counts_json = excluded.toilet_shape_counts_json,
        toilet_color_counts_json = excluded.toilet_color_counts_json,
        toilet_signal_counts_json = excluded.toilet_signal_counts_json,
        computed_at = excluded.computed_at;
    `,
    summaryParameters(profileId, summary),
  );
  return summary;
}

export async function listDailyActivitySummaries(days = 90, now = new Date()) {
  const db = await initializeDatabase();
  const profileId = await getActiveLocalProfileId();
  const range = buildLocalDateRange(days, now);
  const rows = await db.getAllAsync<DailySummaryRow>(
    `
      SELECT * FROM daily_activity_summaries
      WHERE profile_id = $profileId AND date >= $fromDate AND date < $toDate
      ORDER BY date ASC;
    `,
    { $fromDate: range.fromDate, $profileId: profileId, $toDate: range.toDateExclusive },
  );
  const summaries = new Map(rows.map((row) => [row.date, rowToSummary(row)]));
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(now);
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() - (days - 1 - index));
    const dateKey = formatLocalDate(date);
    return summaries.get(dateKey) ?? emptyDailySummary(dateKey);
  });
}

export async function getDailyDataDetails(date: string): Promise<DailyDataDetails> {
  const db = await initializeDatabase();
  const profileId = await getActiveLocalProfileId();
  const summary = await rebuildDailySummary(date, db, profileId);
  const [trainingRows, toiletRows] = await Promise.all([
    db.getAllAsync<TrainingRow>(
      `SELECT * FROM training_sessions WHERE profile_id = $profileId AND local_date = $date AND deleted_at IS NULL ORDER BY ended_at DESC;`,
      { $date: date, $profileId: profileId },
    ),
    db.getAllAsync<ToiletRow>(
      `SELECT * FROM toilet_sessions WHERE profile_id = $profileId AND local_date = $date AND deleted_at IS NULL ORDER BY ended_at DESC;`,
      { $date: date, $profileId: profileId },
    ),
  ]);
  return {
    summary,
    toiletSessions: toiletRows.map(rowToToiletSession),
    trainingSessions: trainingRows.map(rowToTrainingSession),
  };
}

export async function purgeExpiredLocalHealthData(now = new Date()) {
  const db = await initializeDatabase();
  const profileId = await getActiveLocalProfileId();
  const range = buildLocalDateRange(90, now);
  await db.withTransactionAsync(async () => {
    await Promise.all([
      db.runAsync('DELETE FROM training_sessions WHERE profile_id = $profileId AND local_date < $cutoff;', {
        $cutoff: range.fromDate,
        $profileId: profileId,
      }),
      db.runAsync('DELETE FROM habit_checkins WHERE profile_id = $profileId AND date < $cutoff;', {
        $cutoff: range.fromDate,
        $profileId: profileId,
      }),
      db.runAsync('DELETE FROM toilet_sessions WHERE profile_id = $profileId AND local_date < $cutoff;', {
        $cutoff: range.fromDate,
        $profileId: profileId,
      }),
      db.runAsync('DELETE FROM toilet_record_drafts WHERE profile_id = $profileId AND ended_at < $cutoff;', {
        $cutoff: range.fromDateTime,
        $profileId: profileId,
      }),
      db.runAsync('DELETE FROM daily_activity_summaries WHERE profile_id = $profileId AND date < $cutoff;', {
        $cutoff: range.fromDate,
        $profileId: profileId,
      }),
      db.runAsync(
        `DELETE FROM toilet_signal_presets
         WHERE profile_id = $profileId AND deleted_at IS NOT NULL AND substr(deleted_at, 1, 10) < $cutoff;`,
        { $cutoff: range.fromDate, $profileId: profileId },
      ),
      db.runAsync(
        `
          DELETE FROM data_sync_outbox
          WHERE profile_id = $profileId
            AND operation = 'upsert'
            AND (
              (entity_type = 'habit_checkin' AND json_extract(payload_json, '$.date') < $cutoff)
              OR (
                entity_type IN ('training_session', 'toilet_session')
                AND json_extract(payload_json, '$.localDate') < $cutoff
              )
            );
        `,
        { $cutoff: range.fromDate, $profileId: profileId },
      ),
    ]);
  });
}

export function emptyDailySummary(date: string): DailyActivitySummary {
  return buildDailyActivitySummary(date);
}

function summaryParameters(profileId: string, summary: DailyActivitySummary) {
  return {
    $computedAt: new Date().toISOString(),
    $date: summary.date,
    $habitBowel: summary.habit.bowel,
    $habitCompletionCount: summary.habit.completionCount,
    $habitFiber: summary.habit.fiber,
    $habitMovement: summary.habit.movement,
    $habitWater: summary.habit.water,
    $profileId: profileId,
    $toiletAttentionCount: summary.toilet.attentionCount,
    $toiletColorCountsJson: JSON.stringify(summary.toilet.colorCounts),
    $toiletFeelingCountsJson: JSON.stringify(summary.toilet.feelingCounts),
    $toiletLongSessionCount: summary.toilet.longSessionCount,
    $toiletMaxDurationSeconds: summary.toilet.maxDurationSeconds,
    $toiletMedianDurationSeconds: summary.toilet.medianDurationSeconds,
    $toiletSessionCount: summary.toilet.sessionCount,
    $toiletShapeCountsJson: JSON.stringify(summary.toilet.shapeCounts),
    $toiletSignalCountsJson: JSON.stringify(summary.toilet.signalCounts),
    $toiletTotalDurationSeconds: summary.toilet.totalDurationSeconds,
    $trainingSessionCount: summary.training.sessionCount,
    $trainingCompletedCount: summary.training.completedSessionCount,
    $trainingCompletedRepetitions: summary.training.completedRepetitions,
    $trainingTotalDurationSeconds: summary.training.totalDurationSeconds,
  };
}

type TrainingRow = {
  completed_repetitions: number;
  feedback: TrainingSession['feedback'];
  end_reason: TrainingSession['endReason'];
  plan_json: string;
  duration_seconds: number;
  ended_at: string;
  id: string;
  is_completed: number;
  preset_id: string;
  started_at: string;
};
type HabitRow = { bowel: string | null; fiber: string | null; movement: string | null; water: string | null };
type ToiletRow = {
  bleeding: number | null;
  discomfort: number | null;
  duration_seconds: number | null;
  ended_at: string;
  source: ToiletSession['source'] | null;
  time_precision: ToiletSession['timePrecision'];
  outcome: ToiletSession['outcome'];
  feeling: ToiletSession['feeling'];
  id: string;
  local_date: string;
  signals_json: string | null;
  started_at: string;
  stool_color: ToiletSession['stoolColor'];
  stool_shape: ToiletSession['stoolShape'];
};
type DailySummaryRow = {
  date: string;
  habit_bowel: string | null;
  habit_completion_count: number;
  habit_fiber: string | null;
  habit_movement: string | null;
  habit_water: string | null;
  toilet_attention_count: number;
  toilet_color_counts_json: string;
  toilet_feeling_counts_json: string;
  toilet_long_session_count: number;
  toilet_max_duration_seconds: number | null;
  toilet_median_duration_seconds: number | null;
  toilet_session_count: number;
  toilet_shape_counts_json: string;
  toilet_signal_counts_json: string;
  toilet_total_duration_seconds: number | null;
  training_session_count: number;
  training_completed_count: number;
  training_completed_repetitions: number;
  training_total_duration_seconds: number;
};

function rowToSummary(row: DailySummaryRow): DailyActivitySummary {
  return {
    date: row.date,
    habit: {
      bowel: row.habit_bowel === 'not_today' ? 'not_today' : toDailyHabitLevel(row.habit_bowel),
      completionCount: row.habit_completion_count,
      fiber: toDailyHabitLevel(row.habit_fiber),
      movement: toDailyHabitLevel(row.habit_movement),
      water: toDailyHabitLevel(row.habit_water),
    },
    toilet: {
      attentionCount: row.toilet_attention_count,
      colorCounts: parseCountMap(row.toilet_color_counts_json),
      feelingCounts: parseCountMap(row.toilet_feeling_counts_json),
      longSessionCount: row.toilet_long_session_count,
      maxDurationSeconds: row.toilet_max_duration_seconds,
      medianDurationSeconds: row.toilet_median_duration_seconds,
      sessionCount: row.toilet_session_count,
      shapeCounts: parseCountMap(row.toilet_shape_counts_json),
      signalCounts: parseCountMap(row.toilet_signal_counts_json),
      totalDurationSeconds: row.toilet_total_duration_seconds,
    },
    training: {
      completedRepetitions: row.training_completed_repetitions,
      sessionCount: row.training_session_count,
      completedSessionCount: row.training_completed_count,
      totalDurationSeconds: row.training_total_duration_seconds,
    },
  };
}

function rowToTrainingSession(row: TrainingRow): TrainingSession {
  return {
    completedRepetitions: row.completed_repetitions,
    feedback: row.feedback,
    endReason: row.end_reason,
    plan: JSON.parse(row.plan_json),
    durationSeconds: row.duration_seconds,
    endedAt: row.ended_at,
    id: row.id,
    isCompleted: Boolean(row.is_completed),
    presetId: row.preset_id as TrainingSession['presetId'],
    startedAt: row.started_at,
  };
}

function rowToToiletSession(row: ToiletRow): ToiletSession {
  return {
    bleeding: row.bleeding === null ? null : Boolean(row.bleeding),
    discomfort: row.discomfort === null ? null : Boolean(row.discomfort),
    durationSeconds: row.duration_seconds,
    endedAt: row.ended_at,
    feeling: row.feeling,
    outcome: row.outcome ?? null,
    source: row.source ?? undefined,
    timePrecision: row.time_precision ?? 'minute',
    localDate: row.local_date,
    id: row.id,
    signals: parseSignals(row.signals_json),
    startedAt: row.started_at,
    stoolColor: row.stool_color,
    stoolShape: row.stool_shape,
  };
}

function parseSignals(value: string | null): Array<{ id: string; label: string }> {
  try {
    return value ? (JSON.parse(value) as Array<{ id: string; label: string }>) : [];
  } catch {
    return [];
  }
}
function parseCountMap(value: string): CountMap {
  try {
    return JSON.parse(value) as CountMap;
  } catch {
    return {};
  }
}
function formatLocalDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
