import { type TrainingPreset, type TrainingPresetId } from './trainingTypes';

export const trainingPresets: TrainingPreset[] = [
  {
    id: 'beginner',
    name: '3 秒节奏',
    description: '收缩 3 秒，再放松 3 秒。做得轻松就好，不用凑满次数。',
    contractSeconds: 3,
    relaxSeconds: 3,
    repetitions: 10,
  },
  {
    id: 'standard',
    name: '5 秒节奏',
    description: '收缩 5 秒，再放松 5 秒。觉得适合自己，也能充分放松，就选这个节奏。',
    contractSeconds: 5,
    relaxSeconds: 5,
    repetitions: 12,
  },
  {
    id: 'quick',
    name: '短收缩节奏',
    description: '短暂收缩后完全松开。如果下一次提示响起时还没放松，可以暂停，或在设置里延长放松时间。',
    contractSeconds: 1,
    relaxSeconds: 1,
    repetitions: 16,
  },
];

export function getTrainingPreset(presetId: string | undefined): TrainingPreset {
  return trainingPresets.find((preset) => preset.id === presetId) ?? trainingPresets[0];
}

export function isTrainingPresetId(value: string | undefined): value is TrainingPresetId {
  return trainingPresets.some((preset) => preset.id === value);
}
