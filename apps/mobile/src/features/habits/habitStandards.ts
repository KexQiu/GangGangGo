import { type HabitKey, type HabitLevel, type HabitRecordLevel } from './habitTypes';

export type HabitLevelStandard = {
  description: string;
  label: string;
};

export type HabitStandard = {
  goodReference: string;
  levels: Record<HabitLevel, HabitLevelStandard>;
  quickTargetLabel: string;
  title: string;
};

export const habitStandards: Record<HabitKey, HabitStandard> = {
  bowel: {
    goodReference:
      '按排便时的感受选择。排便频率因人而异，今天没有排便也可以记录。发现便血时，即使排便顺畅，也应联系医生。',
    levels: {
      good: {
        description: '排便轻松，没有明显用力或疼痛。',
        label: '顺畅',
      },
      low: {
        description: '大便偏硬、排出费力或耗时较久，也可能疼痛或觉得没排干净。',
        label: '困难',
      },
      medium: {
        description: '能排出来，但过程不够轻松。',
        label: '一般',
      },
    },
    quickTargetLabel: '按实际填写',
    title: '排便情况',
  },
  fiber: {
    goodReference:
      '按一天吃到的食物种类和餐次记录。纤维摄入量还取决于份量。想增加纤维，可以先在一餐里添些蔬菜、全谷或豆类，等身体适应再增加。',
    levels: {
      good: {
        description: '至少 2 餐有蔬菜，并有水果、全谷或豆类之一。',
        label: '较丰富',
      },
      low: {
        description: '今天几乎没吃蔬果、全谷或豆类。',
        label: '较少',
      },
      medium: {
        description: '吃了一些蔬果、全谷或豆类，例如午餐有一份青菜，其他餐主要是精米白面。',
        label: '有一些',
      },
    },
    quickTargetLabel: '较丰富',
    title: '蔬果与全谷',
  },
  movement: {
    goodReference: '把今天实际活动的时间加起来，几分钟也算。步行、骑车、自己推轮椅或做家务都可计入。',
    levels: {
      good: {
        description: '今天累计活动了 30 分钟或更久。分段活动可以相加。',
        label: '30分钟及以上',
      },
      low: {
        description: '今天累计活动少于 10 分钟。',
        label: '少于10分钟',
      },
      medium: {
        description: '今天累计活动至少 10 分钟，还没到 30 分钟。',
        label: '10–29分钟',
      },
    },
    quickTargetLabel: '至少30分钟',
    title: '活动/走动',
  },
  water: {
    goodReference:
      '每杯按约 200 mL 折算。气候温和、活动量较低时，成年女性每日饮水参考量约 1500 mL，成年男性约 1700 mL。天热或出汗多时可能需要更多水。有饮水量限制时请遵循医嘱。',
    levels: {
      good: {
        description: '今天喝了约 8 杯或更多。按实际饮水量填写，无需为凑杯数额外喝水。',
        label: '8杯及以上',
      },
      low: {
        description: '今天约 0–3 杯。可按自己的杯子折算，例如一瓶 600 mL 的水约为 3 杯。',
        label: '0–3杯',
      },
      medium: {
        description: '今天约 4–7 杯。例如，两瓶各 500 mL 的水合计约为 5 杯。',
        label: '4–7杯',
      },
    },
    quickTargetLabel: '8杯及以上（约200 mL/杯）',
    title: '今日饮水',
  },
};

export const noBowelMovementStandard: HabitLevelStandard = {
  label: '今日未排便',
  description: '偶尔一天没有排便很常见。如果排便习惯持续改变，或经常排得费力、有排不尽的感觉，请咨询医生。',
};

export function getHabitLevelStandard(key: HabitKey, level: HabitRecordLevel): HabitLevelStandard {
  if (level === 'not_today') return noBowelMovementStandard;
  return habitStandards[key].levels[level];
}
