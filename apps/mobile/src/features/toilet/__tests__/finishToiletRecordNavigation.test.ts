import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authSessionContext } from '../../../api/sessionContext';
import { finishToiletRecordNavigation } from '../finishToiletRecordNavigation';

const mocks = vi.hoisted(() => ({ alert: vi.fn(), read: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({ router: { replace: mocks.replace } }));
vi.mock('react-native', () => ({ Alert: { alert: mocks.alert } }));
vi.mock('../../data/dailyData', () => ({ getDailyDataDetails: mocks.read }));

const record = { endedAt: '2026-12-01T16:15:00Z', localDate: '2026-12-02', outcome: 'passed' } as const;
const focused = () => true;
beforeEach(() => {
  vi.resetAllMocks();
  authSessionContext.completeAnonymousTransition(authSessionContext.beginTransition());
  mocks.read.mockResolvedValue({ summary: { habit: { bowel: 'not_today' } }, toiletSessions: [record] });
});

describe('optional check-in correction after saving an observation', () => {
  it('opens the recorded day only when the user chooses to update it', async () => {
    const finish = vi.fn();
    await finishToiletRecordNavigation(record, authSessionContext.getGeneration(), focused, finish);
    expect(mocks.read).toHaveBeenCalledWith(record.localDate);
    expect(finish).not.toHaveBeenCalled();
    expect(mocks.replace).not.toHaveBeenCalled();
    const buttons = mocks.alert.mock.calls[0]![2];
    buttons.find((button: { text: string }) => button.text === '更新当天打卡').onPress();
    expect(mocks.replace).toHaveBeenCalledWith({
      pathname: '/habits',
      params: { date: record.localDate, item: 'bowel' },
    });
  });

  it('does not reuse a correction prompt after switching accounts', async () => {
    const finish = vi.fn();
    await finishToiletRecordNavigation(record, authSessionContext.getGeneration(), focused, finish);
    authSessionContext.beginTransition();
    for (const button of mocks.alert.mock.calls[0]![2]) button.onPress();
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(finish).not.toHaveBeenCalled();
  });

  it('continues normally for an unsuccessful attempt or if the optional read fails', async () => {
    const finish = vi.fn();
    const generation = authSessionContext.getGeneration();
    await finishToiletRecordNavigation({ ...record, outcome: 'not_passed' }, generation, focused, finish);
    expect(mocks.read).not.toHaveBeenCalled();
    mocks.read.mockRejectedValue(new Error('read failed'));
    await finishToiletRecordNavigation(record, generation, focused, finish);
    expect(finish).toHaveBeenCalledTimes(2);
    expect(mocks.alert).not.toHaveBeenCalled();
  });
});
