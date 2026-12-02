import { getLocalDateKey } from '../habits/habitLogic';
import {
  getObservationMoment,
  readObservationTime,
  type ManualRecordTime,
  type ObservationMoment,
} from './manualObservationTime';
import type { ToiletSession } from './toiletTypes';

export type TimerRecordTime = Pick<ToiletSession, 'startedAt' | 'endedAt' | 'durationSeconds' | 'localDate'>;

export function timerSpanSeconds(startedAt: string, endedAt: string) {
  return Math.floor((Date.parse(endedAt) - Date.parse(startedAt)) / 1000);
}

export function getTimerEndMoment(endedAt: string): ObservationMoment {
  const date = new Date(endedAt);
  const moment = getObservationMoment(date);
  return { ...moment, time: moment.time + ':' + String(date.getSeconds()).padStart(2, '0') };
}

export function validateCorrectedTimerEnd(
  startedAt: string,
  endedAt: string,
  duration: number | null,
  now = new Date(),
): asserts duration is number {
  const span = timerSpanSeconds(startedAt, endedAt);
  if (!Number.isFinite(span) || span < 0 || Date.parse(endedAt) > now.getTime())
    throw new Error('结束时间应在开始计时之后，并且不能晚于现在。');
  if (duration === null || !Number.isSafeInteger(duration) || duration < 0 || duration > span)
    throw new Error('实际计时时长不能超过从开始到结束的时间，请核对分钟和秒。');
}

export function correctTimerEnd(
  record: TimerRecordTime,
  moment: ObservationMoment,
  activeSeconds?: number,
  now = new Date(),
) {
  const clock = /^(\d{1,2}:[0-5]\d)(?::([0-5]\d))?$/.exec(moment.time.trim().replace(/：/g, ':'));
  if (!clock) throw new Error('请填写实际结束时间，例如 23:55 或 23:55:30。');
  const original = getTimerEndMoment(record.endedAt);
  // 编辑已有记录时保留同一时刻的毫秒，以及夏令时回拨时对应的那一次时刻。
  const sameMoment =
    original.date === moment.date &&
    original.time === moment.time &&
    (moment.utcOffsetMinutes === undefined || moment.utcOffsetMinutes === original.utcOffsetMinutes);
  let endedAt = record.endedAt;
  if (!sameMoment) {
    const minute = readObservationTime(
      { ...moment, time: clock[1]!, utcOffsetMinutes: moment.utcOffsetMinutes ?? original.utcOffsetMinutes },
      now,
    );
    endedAt = new Date(Date.parse(minute) + Number(clock[2] ?? 0) * 1000).toISOString();
  }
  const span = timerSpanSeconds(record.startedAt, endedAt);
  if (
    !sameMoment &&
    record.durationSeconds !== timerSpanSeconds(record.startedAt, record.endedAt) &&
    activeSeconds === undefined
  )
    throw new Error('原记录含暂停或手动调整，请确认实际计时时长。');
  const durationSeconds = activeSeconds ?? (sameMoment ? record.durationSeconds : span);
  validateCorrectedTimerEnd(record.startedAt, endedAt, durationSeconds, now);
  const occurrence: ManualRecordTime = {
    localDate: sameMoment ? (record.localDate ?? getLocalDateKey(new Date(endedAt))) : moment.date,
    timePrecision: 'minute',
    endedAt,
  };
  return { occurrence, durationSeconds };
}
