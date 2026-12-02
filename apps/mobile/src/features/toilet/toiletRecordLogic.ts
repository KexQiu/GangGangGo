import {
  acutePainGuidance,
  bloodTraceGuidance,
  emergencyGuidance,
  ongoingPainGuidance,
  sameDayStoolGuidance,
  stoolColorContext,
  stoolColorGuidance,
  tarryStoolGuidance,
  worseningPainGuidance,
} from '../safety/healthGuidance';
import {
  type ToiletRecordDraft,
  type ToiletSession,
  type ToiletSignal,
  type ToiletStoolColor,
  type ToiletStoolShape,
} from './toiletTypes';

export const MAX_CUSTOM_TOILET_SIGNAL_PRESETS = 8;
export const MAX_TOILET_SIGNALS_PER_SESSION = 5;
export const MAX_TOILET_SIGNAL_LABEL_LENGTH = 12;
export const abdominalPainSignalId = 'builtin-abdominal-pain';

export function hasConflictingPainObservation(draft: Pick<ToiletRecordDraft, 'discomfort' | 'signals'>) {
  return draft.discomfort === false && Boolean(draft.signals?.some((signal) => signal.id === abdominalPainSignalId));
}

/** 草稿保留暂时隐藏的选项，正式记录只保存适用于这次结果的观察。 */
export function finalizeToiletRecordDraft(draft: ToiletRecordDraft): ToiletRecordDraft {
  if (hasConflictingPainObservation(draft)) throw new Error('请先确认是否有疼痛或不适，再保存记录。');
  return draft.outcome === 'not_passed' ? { ...draft, stoolShape: null, stoolColor: null, feeling: null } : draft;
}

export function emptyToiletRecordDraft(durationSeconds: number | null): ToiletRecordDraft {
  return {
    durationSeconds,
    outcome: null,
    feeling: null,
    bleeding: null,
    discomfort: null,
    stoolShape: null,
    stoolColor: null,
    signals: [],
  };
}

export const toiletStoolShapeOptions: Array<{ label: string; value: ToiletStoolShape }> = [
  { label: '偏硬', value: 'hard' },
  { label: '成形', value: 'formed' },
  { label: '偏稀', value: 'loose' },
];

export const toiletStoolColorOptions: Array<{ label: string; value: ToiletStoolColor }> = [
  { label: '棕色', value: 'normal' },
  { label: '其他或不确定', value: 'attention' },
];

export const builtInToiletSignals: ToiletSignal[] = [
  { id: abdominalPainSignalId, label: '腹痛' },
  { id: 'builtin-bloating', label: '腹胀' },
  { id: 'builtin-incomplete', label: '排便不尽' },
  { id: 'builtin-frequency-change', label: '次数变化' },
];

export function getToiletSignalOptions(
  presets: ToiletSignal[],
  initialSignals: ToiletSignal[] | undefined,
  selectedSignals: ToiletSignal[],
): ToiletSignal[] {
  const options = new Map<string, ToiletSignal>();
  // 常用项保持原顺序；编辑旧记录时，显示当时保存的名称。
  for (const signal of [...builtInToiletSignals, ...presets, ...(initialSignals ?? []), ...selectedSignals]) {
    options.set(signal.id, signal);
  }
  return Array.from(options.values());
}

const toiletStoolShapes = new Set<ToiletStoolShape>(toiletStoolShapeOptions.map((option) => option.value));
const toiletStoolColors = new Set<ToiletStoolColor>(['normal', 'attention']);
const toiletStoolColorLabels: Record<ToiletStoolColor, string> = {
  attention: '其他或不确定',
  normal: '棕色',
};

export function getToiletRecordGuidance({
  bleeding,
  discomfort,
  signals,
  stoolColor,
}: Pick<ToiletRecordDraft, 'bleeding' | 'discomfort' | 'signals' | 'stoolColor'>): string | null {
  const hasPain = discomfort || signals?.some((signal) => signal.id === abdominalPainSignalId);
  const hasColorNote = stoolColor === 'attention';
  if (!bleeding && !hasPain) return hasColorNote ? stoolColorGuidance : null;

  const messages: string[] = [];
  if (bleeding) messages.push(emergencyGuidance);
  if (hasPain) messages.push(acutePainGuidance);
  if (bleeding || hasColorNote) messages.push(tarryStoolGuidance, sameDayStoolGuidance);
  if (hasPain) messages.push(worseningPainGuidance, ongoingPainGuidance);
  if (bleeding) messages.push(bloodTraceGuidance);
  else if (hasColorNote) messages.push(stoolColorContext);
  return messages.join('\n\n');
}

export function createToiletRecordDraft(session: ToiletSession): ToiletRecordDraft {
  return {
    bleeding: session.bleeding,
    discomfort: session.discomfort,
    durationSeconds: session.durationSeconds,
    feeling: session.feeling,
    outcome: session.outcome ?? null,
    signals: normalizeToiletSignals(session.signals),
    stoolColor: session.stoolColor ?? null,
    stoolShape: session.stoolShape ?? null,
  };
}

export function getEditableToiletRecordDraft(session: ToiletSession): ToiletRecordDraft {
  const draft = createToiletRecordDraft(session);
  if (session.source) return draft;
  return {
    ...draft,
    feeling: draft.feeling === 'normal' ? null : draft.feeling,
    bleeding: draft.bleeding || null,
    discomfort: draft.discomfort || null,
  };
}

export function applyToiletRecordEdits(original: ToiletSession, values: ToiletRecordDraft): ToiletSession {
  if (sameToiletRecordFields(getEditableToiletRecordDraft(original), values)) return original;
  return { ...original, ...values, source: original.source ?? 'timer' };
}

export function sameToiletRecordFields(left: ToiletRecordDraft, right: ToiletRecordDraft): boolean {
  const leftSignals = left.signals ?? [];
  const rightSignals = right.signals ?? [];
  return (
    left.durationSeconds === right.durationSeconds &&
    left.feeling === right.feeling &&
    (left.outcome ?? null) === (right.outcome ?? null) &&
    left.discomfort === right.discomfort &&
    left.bleeding === right.bleeding &&
    (left.stoolColor ?? null) === (right.stoolColor ?? null) &&
    (left.stoolShape ?? null) === (right.stoolShape ?? null) &&
    leftSignals.length === rightSignals.length &&
    leftSignals.every(
      (signal, index) => signal.id === rightSignals[index].id && signal.label === rightSignals[index].label,
    )
  );
}

export function getToiletStoolShapeLabel(value: ToiletStoolShape | null | undefined): string | null {
  return toiletStoolShapeOptions.find((option) => option.value === value)?.label ?? null;
}

export function getToiletStoolColorLabel(value: ToiletStoolColor | null | undefined): string | null {
  return value ? toiletStoolColorLabels[value] : null;
}

export function isToiletStoolShape(value: unknown): value is ToiletStoolShape {
  return typeof value === 'string' && toiletStoolShapes.has(value as ToiletStoolShape);
}

export function isToiletStoolColor(value: unknown): value is ToiletStoolColor {
  return typeof value === 'string' && toiletStoolColors.has(value as ToiletStoolColor);
}

export function normalizeToiletSignalLabel(value: string): string {
  return value.trim().replace(/\s+/g, ' ').slice(0, MAX_TOILET_SIGNAL_LABEL_LENGTH);
}

export function normalizeToiletSignals(value: unknown): ToiletSignal[] {
  if (!Array.isArray(value)) return [];

  const signalIds = new Set<string>();
  const signals: ToiletSignal[] = [];

  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const signal = item as Partial<ToiletSignal>;
    const label = typeof signal.label === 'string' ? normalizeToiletSignalLabel(signal.label) : '';
    if (typeof signal.id !== 'string' || signal.id.length === 0 || label.length === 0 || signalIds.has(signal.id))
      continue;

    signalIds.add(signal.id);
    signals.push({ id: signal.id, label });
    if (signals.length >= MAX_TOILET_SIGNALS_PER_SESSION) break;
  }

  return signals;
}
