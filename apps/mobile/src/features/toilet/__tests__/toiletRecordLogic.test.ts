import { describe, expect, it } from 'vitest';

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
} from '../../safety/healthGuidance';
import {
  builtInToiletSignals,
  createToiletRecordDraft,
  getToiletRecordGuidance,
  isToiletStoolColor,
  MAX_TOILET_SIGNALS_PER_SESSION,
  normalizeToiletSignalLabel,
  normalizeToiletSignals,
  toiletStoolColorOptions,
} from '../toiletRecordLogic';

describe('toilet record logic', () => {
  const noSymptoms = { bleeding: false, discomfort: false };

  it('shows the same pain advice for the discomfort flag and the built-in abdominal pain entry', () => {
    const abdominalPain = builtInToiletSignals.find((signal) => signal.label === '腹痛')!;
    const painText = [acutePainGuidance, worseningPainGuidance, ongoingPainGuidance].join('\n\n');
    expect(getToiletRecordGuidance({ ...noSymptoms, discomfort: true })).toBe(painText);
    expect(getToiletRecordGuidance({ ...noSymptoms, signals: [abdominalPain] })).toBe(painText);
    expect(getToiletRecordGuidance({ ...noSymptoms, discomfort: true, signals: [abdominalPain] })).toBe(painText);
    expect(getToiletRecordGuidance({ ...noSymptoms, signals: [{ id: 'custom', label: '昨天没腹痛' }] })).toBeNull();
  });

  it('puts bleeding emergencies first and preserves pain advice when several observations apply', () => {
    const text = getToiletRecordGuidance({ bleeding: true, discomfort: true, stoolColor: 'attention' });
    expect(text?.split('\n\n')).toEqual([
      emergencyGuidance,
      acutePainGuidance,
      tarryStoolGuidance,
      sameDayStoolGuidance,
      worseningPainGuidance,
      ongoingPainGuidance,
      bloodTraceGuidance,
    ]);
  });

  it('keeps unfamiliar colors conditional and independent of the pain flag', () => {
    expect(getToiletRecordGuidance({ ...noSymptoms, stoolColor: 'attention' })).toBe(stoolColorGuidance);
    const combined = getToiletRecordGuidance({ ...noSymptoms, discomfort: true, stoolColor: 'attention' });
    expect(combined).toContain(stoolColorContext);
    expect(combined).toContain(tarryStoolGuidance);
    expect(combined).toContain(sameDayStoolGuidance);
    expect(combined).toContain(acutePainGuidance);
    expect(combined).toContain(ongoingPainGuidance);
    expect(getToiletRecordGuidance({ ...noSymptoms, stoolColor: 'normal' })).toBeNull();
    expect(getToiletRecordGuidance(noSymptoms)).toBeNull();
  });

  it('keeps sessions editable with empty optional details', () => {
    const draft = createToiletRecordDraft({
      bleeding: false,
      discomfort: false,
      durationSeconds: 427,
      endedAt: '2026-07-20T08:07:00.000Z',
      feeling: 'normal',
      id: 'minimal-session',
      startedAt: '2026-07-20T08:00:00.000Z',
    });

    expect(draft).toMatchObject({ signals: [], stoolColor: null, stoolShape: null });
  });

  it('accepts only the current color choices', () => {
    expect(toiletStoolColorOptions).toEqual([
      { label: '棕色', value: 'normal' },
      { label: '其他或不确定', value: 'attention' },
    ]);
    expect(isToiletStoolColor('other')).toBe(false);

    const draft = createToiletRecordDraft({
      bleeding: false,
      discomfort: false,
      durationSeconds: 180,
      endedAt: '2026-07-27T08:03:00.000Z',
      feeling: 'normal',
      id: 'attention-color',
      signals: [],
      startedAt: '2026-07-27T08:00:00.000Z',
      stoolColor: 'attention',
      stoolShape: null,
    });

    expect(draft.stoolColor).toBe('attention');
  });

  it('normalizes custom labels and rejects malformed or duplicate signal snapshots', () => {
    expect(normalizeToiletSignalLabel('  饮食   变化  ')).toBe('饮食 变化');
    expect(
      normalizeToiletSignals([
        { id: 'pain', label: ' 腹痛 ' },
        { id: 'pain', label: '重复' },
        { id: '', label: '无效' },
        { id: 'blank', label: '   ' },
      ]),
    ).toEqual([{ id: 'pain', label: '腹痛' }]);
  });

  it('bounds each session to the supported signal count', () => {
    const signals = Array.from({ length: MAX_TOILET_SIGNALS_PER_SESSION + 2 }, (_, index) => ({
      id: `signal-${index}`,
      label: `信号${index}`,
    }));

    expect(normalizeToiletSignals(signals)).toHaveLength(MAX_TOILET_SIGNALS_PER_SESSION);
  });
});
