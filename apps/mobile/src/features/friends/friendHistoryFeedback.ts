type HistoryQuery = {
  items: readonly unknown[];
  status: 'pending' | 'error' | 'success';
  fetchStatus: 'fetching' | 'paused' | 'idle';
  isFetchNextPageError: boolean;
};

type HistoryFeedback = { title: string; body?: string; retry?: 'latest' | 'older' };

export function getFriendHistoryFeedback(query: HistoryQuery): HistoryFeedback | null {
  if (query.isFetchNextPageError) return { title: '更早的互动没能加载', retry: 'older' };
  if (query.fetchStatus === 'paused' || query.status === 'error') {
    return {
      title: query.items.length ? '互动记录没能更新' : '这次没能打开互动记录',
      body: query.items.length ? '这里先显示上次读到的内容。' : '检查一下网络，再试一次。',
      retry: 'latest',
    };
  }
  if (query.items.length) return null;
  if (query.status === 'pending') return { title: '正在读取互动记录…' };
  return { title: '还没有互动', body: '你们的提醒和回复会出现在这里。' };
}
