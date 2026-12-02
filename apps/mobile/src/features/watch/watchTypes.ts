import type { HabitKey, HabitRecordLevel } from '../habits/habitTypes';
import type { ToiletTimerStage } from '../toilet/toiletTypes';
import type { TrainingPresetId, TrainingSession } from '../training/trainingTypes';

export type WatchTrainingModeConfig = {
  holdSeconds: number;
  id: TrainingPresetId;
  restSeconds: number;
  rounds: number;
};

export type WatchEventOwner = { userId: string; profileId: string };

export type WatchTodayState = {
  schemaVersion: 6;
  revision: number;
  account: {
    isLoggedIn: boolean;
    nickname: null | string;
    owner: WatchEventOwner | null;
  };
  canUseActions: boolean;
  date: string;
  generatedAt: string;
  habits: {
    recordVersion?: string;
    fieldVersions?: Partial<Record<HabitKey, string | null>>;
    bowelDone: boolean;
    completion: 0 | 1 | 2 | 3 | 4;
    fiberDone: boolean;
    movementDone: boolean;
    waterDone: boolean;
  };
  pendingEventCount: number;
  toilet: {
    elapsedSeconds: number;
    isPaused: boolean;
    isRunning: boolean;
    sessionCount: number;
    sessionId: string | null;
    stage: null | ToiletTimerStage;
  };
  training: {
    completedSets: number;
    target: 1 | 2 | null;
    done: boolean;
  };
  trainingModes: WatchTrainingModeConfig[];
};

export type WatchEvent =
  | {
      createdAt: string;
      id: string;
      schemaVersion: 4;
      owner: WatchEventOwner;
      payload: { session: TrainingSession };
      type: 'training_finished';
    }
  | {
      createdAt: string;
      id: string;
      schemaVersion: 4;
      owner: WatchEventOwner;
      payload: {
        habitKey: HabitKey;
        level: HabitRecordLevel | null;
        snapshot?: { date: string; recordVersion: string; fieldVersion?: string };
      };
      type: 'habit_toggled';
    }
  | {
      createdAt: string;
      id: string;
      schemaVersion: 4;
      owner: WatchEventOwner;
      payload: {
        action: 'finish' | 'pause' | 'resume';
        sessionId: string;
        elapsedSeconds: number;
      };
      type: 'toilet_timer_action';
    };

export type WatchEventAck = {
  eventId: string;
  message?: string;
  state?: WatchTodayState;
  stateJson?: string;
  status: 'accepted' | 'duplicate' | 'retryable' | 'rejected';
};

export type WatchConnectivityStatus = {
  isPaired: boolean;
  isReachable: boolean;
  isSupported: boolean;
  isWatchAppInstalled: boolean;
};

export type WatchConnectivityDebugInfo = WatchConnectivityStatus & {
  activationError?: string | null;
  activationState: string;
  embeddedWatchBundleIdentifiers: string[];
  iPhoneBundleIdentifier?: string | null;
  isSessionSupported: boolean;
};

export type WatchSyncResult = {
  reason?: string;
  sent: boolean;
};
