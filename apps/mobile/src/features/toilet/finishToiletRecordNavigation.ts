import { router } from 'expo-router';
import { Alert } from 'react-native';
import { authSessionContext } from '../../api/sessionContext';
import { routes } from '../../navigation/routes';
import { getDailyDataDetails } from '../data/dailyData';
import { getLocalDateKey, hasBowelRecordConflict } from '../habits/habitLogic';
import type { ToiletSession } from './toiletTypes';

/** The observation is already saved. A check-in change is a separate, optional action. */
export async function finishToiletRecordNavigation(
  record: Pick<ToiletSession, 'endedAt' | 'localDate' | 'outcome'>,
  generation: number,
  isFocused: () => boolean,
  finish: () => void,
) {
  const isCurrent = () => authSessionContext.isGenerationCurrent(generation) && isFocused();
  if (!isCurrent()) return;
  if (record.outcome === 'passed') {
    const date = record.localDate ?? getLocalDateKey(new Date(record.endedAt));
    try {
      const { summary, toiletSessions } = await getDailyDataDetails(date);
      if (!isCurrent()) return;
      if (hasBowelRecordConflict(summary.habit.bowel, toiletSessions)) {
        Alert.alert(
          '如厕记录已保存',
          `${date} 的小账本还记着未排便。要一起更新那天的打卡吗？`,
          [
            {
              text: '暂时保留',
              style: 'cancel',
              onPress: () => {
                if (isCurrent()) finish();
              },
            },
            {
              text: '更新当天打卡',
              onPress: () => {
                if (isCurrent()) router.replace({ pathname: routes.habits, params: { date, item: 'bowel' } });
              },
            },
          ],
          { cancelable: false },
        );
        return;
      }
    } catch {
      // History also offers correction if the optional follow-up read is unavailable.
    }
  }
  if (isCurrent()) finish();
}
