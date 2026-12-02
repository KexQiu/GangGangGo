import { describe, expect, it, vi } from 'vitest';
import { getObservationMoment, readObservationTime } from '../manualObservationTime';
import { correctTimerEnd, getTimerEndMoment } from '../timerEndCorrection';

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
  applyToiletRecordEdits,
  builtInToiletSignals,
  createToiletRecordDraft,
  emptyToiletRecordDraft,
  finalizeToiletRecordDraft,
  hasConflictingPainObservation,
  getEditableToiletRecordDraft,
  getToiletRecordGuidance,
  getToiletSignalOptions,
  isToiletStoolColor,
  MAX_TOILET_SIGNALS_PER_SESSION,
  normalizeToiletSignalLabel,
  normalizeToiletSignals,
  toiletStoolColorOptions,
} from '../toiletRecordLogic';

describe('toilet record logic', () => {
  const noSymptoms = { bleeding: false, discomfort: false };

  it('requires an explicit resolution only for confirmed no discomfort plus the built-in abdominal pain', () => {
    const abdominalPain = builtInToiletSignals.find((signal) => signal.label === '腹痛')!;
    const conflicted = { ...emptyToiletRecordDraft(300), discomfort: false, signals: [abdominalPain] };
    expect(hasConflictingPainObservation(conflicted)).toBe(true);
    expect(() => finalizeToiletRecordDraft(conflicted)).toThrow('确认');
    expect(finalizeToiletRecordDraft({ ...conflicted, discomfort: true }).signals).toEqual([abdominalPain]);
    expect(finalizeToiletRecordDraft({ ...conflicted, signals: [] }).discomfort).toBe(false);
    expect(hasConflictingPainObservation({ ...conflicted, discomfort: null })).toBe(false);
    expect(hasConflictingPainObservation({ ...conflicted, signals: [{ id: 'custom', label: '以前腹痛' }] })).toBe(
      false,
    );
  });

  it('uses one device-local date and clock after travel and preserves either repeated hour', () => {
    vi.stubEnv('TZ', 'America/Los_Angeles');
    try {
      const now = new Date('2026-12-04T12:00Z');
      const original = new Date('2026-12-01T00:00:00Z');
      const moment = getObservationMoment(original, '2026-12-01', 'minute');
      expect(moment.date).toBe('2026-11-30');
      expect(+new Date(readObservationTime({ ...moment, time: '16:05' }, now)) - +original).toBe(300000);
      const record = { startedAt: '2026-11-01T08:10:00Z', endedAt: '2026-11-01T09:55:00Z', durationSeconds: 6300 };
      const end = { ...getTimerEndMoment(record.endedAt), time: '01:45:00' };
      expect(correctTimerEnd(record, end, undefined, now).durationSeconds).toBe(95 * 60);
      expect(correctTimerEnd(record, { ...end, utcOffsetMinutes: -420 }, undefined, now).durationSeconds).toBe(35 * 60);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('corrects a forgotten timer without assuming when a past pause happened', () => {
    const startedAt = new Date(2026, 8, 28, 23, 50, 0).toISOString();
    const endedAt = new Date(2026, 8, 29, 0, 10, 0).toISOString();
    const now = new Date(2026, 8, 29, 8, 0, 0);
    const record = { startedAt, endedAt, durationSeconds: 1200 };
    const earlier = { date: '2026-09-28', time: '23:55' };
    expect(correctTimerEnd(record, earlier, undefined, now)).toMatchObject({
      durationSeconds: 300,
      occurrence: { localDate: earlier.date },
    });
    const paused = { ...record, durationSeconds: 900 };
    expect(() => correctTimerEnd(paused, earlier, undefined, now)).toThrow('确认实际');
    expect(correctTimerEnd(paused, earlier, 140, now).durationSeconds).toBe(140);
    expect(() => correctTimerEnd(paused, earlier, 301, now)).toThrow('超过');
    expect(() => correctTimerEnd(record, { ...earlier, time: '23:49' }, undefined, now)).toThrow('开始计时');
    expect(() => correctTimerEnd(record, { date: '2026-09-29', time: '08:00:01' }, undefined, now)).toThrow();
    expect(correctTimerEnd(paused, getTimerEndMoment(endedAt), undefined, now)).toEqual({
      durationSeconds: 900,
      occurrence: { localDate: '2026-09-29', endedAt, timePrecision: 'minute' },
    });
  });

  it('validates local observation dates, including the full 90-day window and future minutes', () => {
    const now = new Date(2026, 11, 1, 9, 15, 30);
    expect(readObservationTime({ date: '2026-09-03', time: '0：00' }, now)).toBe(new Date(2026, 8, 3).toISOString());
    const dateOnly = { date: '2026-12-01', time: '' };
    expect(new Date(readObservationTime(dateOnly, now)).getTime()).toBeLessThanOrEqual(now.getTime());
    expect(getObservationMoment(new Date('2026-11-30T14:00:00Z'), '2026-12-01', 'day')).toEqual(dateOnly);
    for (const [date, time] of [
      ['2026-09-02', '23:59'],
      ['2026-12-01', '09:16'],
      ['2026-11-31', '10:30'],
      ['2026-11-22', '24:00'],
    ]) {
      expect(() => readObservationTime({ date, time }, now)).toThrow();
    }
  });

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

  it('only treats legacy preselected feelings and unchecked symptoms as unconfirmed', () => {
    const legacy = {
      id: 'legacy',
      startedAt: '2026-09-27T10:00:00Z',
      endedAt: '2026-09-27T10:03:00Z',
      durationSeconds: 180,
      feeling: 'normal' as const,
      bleeding: false,
      discomfort: true,
    };
    const draft = getEditableToiletRecordDraft(legacy);
    expect(draft).toMatchObject({ feeling: null, bleeding: null, discomfort: true });
    expect(applyToiletRecordEdits(legacy, draft)).toBe(legacy);
    const confirmed = applyToiletRecordEdits(legacy, { ...draft, bleeding: false });
    expect(confirmed).toMatchObject({ source: 'timer', bleeding: false, feeling: null, discomfort: true });
    expect(getEditableToiletRecordDraft(confirmed)).toMatchObject({ feeling: null, bleeding: false, discomfort: true });
    expect(applyToiletRecordEdits(legacy, { ...draft, feeling: 'normal' })).toMatchObject({
      source: 'timer',
      feeling: 'normal',
      bleeding: null,
    });
    expect(getEditableToiletRecordDraft({ ...legacy, feeling: 'difficult' }).feeling).toBe('difficult');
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

  it('keeps removed shortcuts visible when editing a full historical record, even after deselecting them', () => {
    const archivedSignals = Array.from({ length: MAX_TOILET_SIGNALS_PER_SESSION }, (_, index) => ({
      id: `archived-${index}`,
      label: `旧信号${index}`,
    }));
    const activePreset = { id: 'current', label: '现在常用' };
    expect(getToiletSignalOptions([activePreset], archivedSignals, archivedSignals.slice(1))).toEqual([
      ...builtInToiletSignals,
      activePreset,
      ...archivedSignals,
    ]);
    expect(getToiletSignalOptions([activePreset], undefined, [])).toEqual([...builtInToiletSignals, activePreset]);
  });

  it('keeps the recorded label when the same shortcut is present and a selected signal when its shortcut is removed', () => {
    const saved = { id: 'label-1', label: '当时用的名称' };
    const selected = { id: 'label-2', label: '这次刚选的' };
    const options = getToiletSignalOptions([{ id: saved.id, label: '新的名称' }], [saved], [saved, selected]);
    expect(options).toEqual([...builtInToiletSignals, saved, selected]);
  });
});
