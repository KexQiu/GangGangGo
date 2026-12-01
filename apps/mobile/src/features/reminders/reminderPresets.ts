import {
  DEFAULT_LUNCH_QUIET_HOURS_END,
  DEFAULT_LUNCH_QUIET_HOURS_START,
  DEFAULT_QUIET_HOURS_END,
  DEFAULT_QUIET_HOURS_START,
} from './reminderLogic';

export const kegelReminderCounts = [1, 2, 3];

export const quietOptions = [
  {
    description: '夜间暂停训练和久坐提醒',
    ranges: [{ end: DEFAULT_QUIET_HOURS_END, id: 'night', start: DEFAULT_QUIET_HOURS_START }],
    title: '夜间勿扰',
  },
  {
    description: '午休和夜里暂停训练和久坐提醒',
    ranges: [
      { end: DEFAULT_LUNCH_QUIET_HOURS_END, id: 'lunch', start: DEFAULT_LUNCH_QUIET_HOURS_START },
      { end: DEFAULT_QUIET_HOURS_END, id: 'night', start: DEFAULT_QUIET_HOURS_START },
    ],
    title: '午休 + 夜间',
  },
  {
    description: '不额外设置勿扰时段',
    ranges: [],
    title: '关闭勿扰',
  },
] as const;
