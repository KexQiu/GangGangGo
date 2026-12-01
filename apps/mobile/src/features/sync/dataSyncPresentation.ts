import type { DataSyncOverview } from '../../storage/dataSyncOutbox';
import type { SyncTaskStatus } from './syncCoordinatorCore';

export function getDataSyncMessage(
  task: SyncTaskStatus,
  overview: DataSyncOverview | null,
  reading: boolean,
  readError: string | null,
) {
  if (task.phase === 'running') return '正在同步你的记录…';
  if (task.phase === 'error') return `这次没同步完。${task.lastError ?? '等一会儿再试吧。'}`;
  if (readError) return '这会儿还看不到同步进度，可以再查一次。';
  if (reading || !overview) return '正在查看同步进度…';
  if (overview.pendingCount > 0) return `还有 ${overview.pendingCount} 项改动没传上去。`;
  if (task.phase === 'skipped') return task.skipReason ?? '这次先没同步。';
  if (task.phase === 'success') return '记录都同步好了。';
  return '还没确认这次同步完成。';
}
