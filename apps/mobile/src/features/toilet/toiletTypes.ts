export type ToiletFeeling = 'smooth' | 'normal' | 'difficult';
export type ToiletOutcome = 'passed' | 'not_passed';

export type ToiletStoolShape = 'hard' | 'formed' | 'loose';

export type ToiletStoolColor = 'normal' | 'attention';

export type ToiletSignal = {
  id: string;
  label: string;
};

export type ToiletSignalPreset = ToiletSignal & {
  createdAt: string;
  updatedAt: string;
};

export type ToiletTimerStage = 'normal' | 'gentle_warning' | 'strong_warning' | 'overtime' | 'severe_warning';

export type ToiletSession = {
  id: string;
  startedAt: string;
  endedAt: string;
  source?: 'timer' | 'manual';
  timePrecision?: 'day' | 'minute';
  localDate?: string;
  outcome?: ToiletOutcome | null;
  durationSeconds: number | null;
  feeling: ToiletFeeling | null;
  discomfort: boolean | null;
  bleeding: boolean | null;
  signals?: ToiletSignal[];
  stoolColor?: ToiletStoolColor | null;
  stoolShape?: ToiletStoolShape | null;
};

export type ToiletRecordDraft = Pick<
  ToiletSession,
  'bleeding' | 'discomfort' | 'durationSeconds' | 'feeling' | 'outcome' | 'signals' | 'stoolColor' | 'stoolShape'
>;
