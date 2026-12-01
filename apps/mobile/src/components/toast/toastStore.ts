import { create } from 'zustand';

export type AppToastType = 'error' | 'info' | 'success';
type AppToast = { message: string; type: AppToastType };
type ToastState = { toast: AppToast | null; sheets: string[] };

export const useToastStore = create<ToastState>(() => ({ toast: null, sheets: [] }));
let timeout: ReturnType<typeof setTimeout> | undefined;

export function showToast(
  message: string,
  { durationMs = 3000, type = 'info' }: { durationMs?: number; type?: AppToastType } = {},
) {
  const text = message.trim();
  if (!text) return;
  clearTimeout(timeout);
  useToastStore.setState({ toast: { message: text, type } });
  timeout = setTimeout(() => useToastStore.setState({ toast: null }), durationMs);
}

// Only the frontmost native modal (or the page underneath) should display the message.
export function registerToastSheet(id: string) {
  useToastStore.setState(({ sheets }) => ({ sheets: [...sheets, id] }));
  return () => useToastStore.setState(({ sheets }) => ({ sheets: sheets.filter((sheet) => sheet !== id) }));
}

export function toastForHost(state: ToastState, sheetId?: string) {
  return state.sheets.at(-1) === sheetId ? state.toast : null;
}
