import type {
  FriendSharedDay,
  HabitCheckInSyncPayload,
  ToiletSessionSyncPayload,
  ToiletSignalPresetSyncPayload,
  TrainingSessionSyncPayload,
  TrainingPreferences,
} from '@xiaotidu/contracts';

// 字段与实际契约逐项对应；新增同步/共享字段时，类型检查要求同步补充说明。
export const syncDisclosureFields = {
  trainingPreferences: {
    presets: '各节奏参数',
    dailyTarget: '个人记录目标',
    onboardingSeen: '是否已阅读动作说明',
  } satisfies Record<keyof TrainingPreferences, string>,
  training: {
    presetId: '训练方案',
    startedAt: '起止时间',
    endedAt: '起止时间',
    localDate: '记录日期',
    durationSeconds: '时长',
    completedRepetitions: '完成次数',
    isCompleted: '完成状态',
    feedback: '不适反馈（未反馈／无不适／有不适）',
    endReason: '结束原因',
    plan: '本次训练参数',
  } satisfies Record<keyof TrainingSessionSyncPayload, string>,
  habit: {
    date: '记录日期',
    water: '饮水记录分档',
    fiber: '蔬果与全谷记录分档',
    movement: '活动时长分档',
    bowel: '排便情况（含今日未排便）',
  } satisfies Record<keyof HabitCheckInSyncPayload, string>,
  toilet: {
    startedAt: '起止时间',
    endedAt: '起止时间',
    localDate: '记录日期',
    durationSeconds: '具体时长',
    feeling: '排便感受',
    outcome: '本次是否排出',
    source: '计时或手动补记',
    timePrecision: '是否只记日期',
    discomfort: '不适',
    bleeding: '便血',
    stoolShape: '形状',
    stoolColor: '颜色',
    signals: '自定义小信号文字',
  } satisfies Record<keyof ToiletSessionSyncPayload, string>,
  signalPresets: { label: '常用小信号文字', createdAt: '创建时间' } satisfies Record<
    keyof ToiletSignalPresetSyncPayload,
    string
  >,
};

type SharedFields<Kind extends 'training' | 'habit' | 'toilet', Level extends 'summary' | 'detailed'> = Record<
  Exclude<keyof Extract<FriendSharedDay[Kind], { level: Level }>, 'level'>,
  string
>;

export const friendDisclosureFields = {
  training: {
    summary: { trainingRecorded: '当天是否有训练记录（包括提前结束并保存的记录）' } satisfies SharedFields<
      'training',
      'summary'
    >,
    detailed: {
      trainingRecorded: '当天是否有训练记录（包括提前结束并保存的记录）',
      sessionCount: '训练记录数',
      completedSessionCount: '完成组数',
      completedRepetitions: '完成次数',
      totalDurationSeconds: '总训练时长',
    } satisfies SharedFields<'training', 'detailed'>,
  },
  habit: {
    summary: { completionCount: '当天记录项数', streakDays: '连续记满四项的天数' } satisfies SharedFields<
      'habit',
      'summary'
    >,
    detailed: {
      completionCount: '当天记录项数',
      streakDays: '连续记满四项的天数',
      water: '饮水记录分档',
      fiber: '蔬果与全谷记录分档',
      movement: '活动时长分档',
      bowel: '排便情况（含今日未排便）',
    } satisfies SharedFields<'habit', 'detailed'>,
  },
  toilet: {
    summary: { toiletRecorded: '当天是否有记录' } satisfies SharedFields<'toilet', 'summary'>,
    detailed: {
      toiletRecorded: '当天是否有记录',
      sessionCount: '记录次数',
      totalDurationSeconds: '已记录时长合计',
      medianDurationSeconds: '时长中位数',
      maxDurationSeconds: '最长时长',
      longSessionCount: '达到10分钟的次数',
      feelingCounts: '各感受次数',
      shapeCounts: '各形状次数',
      colorCounts: '各颜色次数',
      attentionCount: '带观察标记的记录数',
      signalCounts: '自定义小信号原文及各自出现次数',
    } satisfies SharedFields<'toilet', 'detailed'>,
  },
};

export function describeDisclosureFields(fields: Record<string, string>) {
  return [...new Set(Object.values(fields))].join('、');
}

export const toiletObservationDescription =
  '便血、不适、小信号中选了任一项，或将便色记为「其他或不确定」，这条记录就计一次观察标记。';
