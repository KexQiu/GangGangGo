import {
  DEFAULT_LUNCH_QUIET_HOURS_END,
  DEFAULT_LUNCH_QUIET_HOURS_START,
  DEFAULT_QUIET_HOURS_END,
  DEFAULT_QUIET_HOURS_START,
  MAX_QUIET_HOURS_RANGES,
  parseTimeToMinutes,
} from './reminderLogic';
import type { QuietHoursRange } from './reminderTypes';

export function getReminderSummary(state: {
  saveFailed: boolean;
  isSyncing: boolean;
  error: string | null;
  needsPermission: boolean;
  remindersOn: boolean;
  nextReminderAt: number | null;
  scheduledCount: number;
}) {
  if (state.saveFailed) return { title: '这次改动还没保存', body: '仍按上次保存的设置提醒你。' };
  if (state.isSyncing) return { title: '正在安排提醒…', body: '正在和手机核对时间。' };
  if (state.error) return { title: '提醒需要重试', body: '设置已保存，可以重新安排提醒。' };
  if (!state.remindersOn) return { title: '提醒都关着', body: '想什么时候收到提醒？在下面打开你需要的那一项。' };
  if (state.needsPermission) return { title: '还差一步，打开系统通知', body: '时间已经存好，允许通知后就能收到提醒。' };
  if (state.nextReminderAt === null) {
    return { title: '当前时段没有可发的提醒', body: '可以缩短勿扰时段，或调一下久坐提醒的间隔。' };
  }
  const nextTime = new Date(state.nextReminderAt).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return { title: '每日提醒已安排', body: `下次预计在 ${nextTime}，每天共 ${state.scheduledCount} 条。` };
}

export function areQuietRangesEqual(left: readonly QuietHoursRange[], right: readonly QuietHoursRange[]): boolean {
  const normalizedLeft = normalizeComparableRanges(left);
  const normalizedRight = normalizeComparableRanges(right);

  if (normalizedLeft.length !== normalizedRight.length) return false;
  return normalizedLeft.every((range, index) => {
    const rightRange = normalizedRight[index];
    return range.start === rightRange.start && range.end === rightRange.end;
  });
}

function normalizeComparableRanges(ranges: readonly QuietHoursRange[]) {
  return ranges
    .map((range) => ({ end: range.end, start: range.start }))
    .sort((a, b) => (parseTimeToMinutes(a.start) ?? 0) - (parseTimeToMinutes(b.start) ?? 0));
}

export { formatQuietHoursRange as formatRange } from './reminderLogic';

export function nextQuietRange(ranges: QuietHoursRange[], kind: 'lunch' | 'custom'): QuietHoursRange | null {
  if (ranges.length >= MAX_QUIET_HOURS_RANGES) return null;
  let start = kind === 'lunch' ? DEFAULT_LUNCH_QUIET_HOURS_START : '21:00';
  let end = kind === 'lunch' ? DEFAULT_LUNCH_QUIET_HOURS_END : '22:00';
  while (ranges.some((range) => range.start === start && range.end === end)) {
    if (kind === 'lunch') return null;
    start = addMinutesToTime(start, -60);
    end = addMinutesToTime(end, -60);
  }
  let index = 1;
  while (ranges.some((range) => range.id === `${kind}-${index}`)) index++;
  return { id: `${kind}-${index}`, start, end };
}

export function shiftQuietRange(ranges: QuietHoursRange[], id: string, field: 'start' | 'end', minutes: number) {
  const range = ranges.find((item) => item.id === id);
  if (!range) return null;
  const time = addMinutesToTime(range[field], minutes);
  if (time === range[field === 'start' ? 'end' : 'start']) return null;
  return ranges.map((item) => (item.id === id ? { ...item, [field]: time } : item));
}

export function addMinutesToTime(time: string, deltaMinutes: number): string {
  const currentMinutes = parseTimeToMinutes(time) ?? 0;
  const nextMinutes = (currentMinutes + deltaMinutes + 24 * 60) % (24 * 60);
  const hours = Math.floor(nextMinutes / 60)
    .toString()
    .padStart(2, '0');
  const minutes = (nextMinutes % 60).toString().padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function getRangeTitle(range: QuietHoursRange, index: number): string {
  if (range.start === DEFAULT_LUNCH_QUIET_HOURS_START && range.end === DEFAULT_LUNCH_QUIET_HOURS_END) {
    return '午休勿扰';
  }
  if (range.start === DEFAULT_QUIET_HOURS_START && range.end === DEFAULT_QUIET_HOURS_END) {
    return '夜间勿扰';
  }
  return `勿扰时段 ${index + 1}`;
}
