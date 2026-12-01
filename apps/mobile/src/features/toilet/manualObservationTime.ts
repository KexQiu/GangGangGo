import { buildLocalDateRange } from '../../storage/dateRange';
import { getLocalDateKey } from '../habits/habitLogic';

export type ObservationMoment = { date: string; time: string };
export type ManualRecordTime = { localDate: string; timePrecision: 'day' | 'minute'; endedAt: string };

export function getObservationMoment(
  date: Date,
  localDate = getLocalDateKey(date),
  precision: 'day' | 'minute' = 'minute',
): ObservationMoment {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return { date: localDate, time: precision === 'day' ? '' : `${hours}:${minutes}` };
}

export function readObservationTime(moment: ObservationMoment, now = new Date()): string {
  const enteredTime = moment.time.trim().replace('：', ':');
  const time = /^(\d{1,2}):([0-5]\d)$/.exec(enteredTime);
  if (enteredTime && (!time || Number(time[1]) > 23))
    throw new Error('时间请按 24 小时制填写，例如 08:30，也可以只记日期。');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(moment.date)) throw new Error('请选择有效的发生日期。');
  const [year, month, day] = moment.date.split('-').map(Number);
  const date = new Date(year, month - 1, day, Number(time?.[1] ?? 0), Number(time?.[2] ?? 0));
  if (getLocalDateKey(date) !== moment.date || (time && date.getHours() !== Number(time[1])))
    throw new Error('这个日期或时间无效，请重新选择。');
  if (date > now || moment.date < buildLocalDateRange(90, now).fromDate)
    throw new Error('可以补记近 90 天内已发生的观察，请检查日期和时间。');
  return date.toISOString();
}
