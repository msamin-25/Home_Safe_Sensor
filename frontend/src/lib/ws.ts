import { API_URL, DEMO_MODE } from './api';

export type FeedMessage = { type: string } & Record<string, unknown>;

/**
 * Reconnecting WebSocket for /ws/households/{id}. Returns a close function.
 * Exponential backoff (1 s → 15 s). Calls onStatus with 'open' | 'closed'.
 */
export function connectHouseholdFeed(
  householdId: number,
  token: string,
  onMessage: (m: FeedMessage) => void,
  onStatus?: (s: 'open' | 'closed') => void,
): () => void {
  if (DEMO_MODE) {
    // Online demo: the in-browser recording pushes the same update messages.
    let stopped = false;
    let unsubscribe: (() => void) | undefined;
    void import('@/features/demo/server').then((demo) => {
      if (stopped) return;
      unsubscribe = demo.subscribe(householdId, onMessage);
      onStatus?.('open');
    });
    return () => {
      stopped = true;
      unsubscribe?.();
    };
  }
  let ws: WebSocket | null = null;
  let stopped = false;
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const url = `${API_URL.replace(/^http/, 'ws')}/ws/households/${householdId}?token=${encodeURIComponent(token)}`;

  const open = () => {
    if (stopped) return;
    ws = new WebSocket(url);
    ws.onopen = () => {
      attempt = 0;
      onStatus?.('open');
    };
    ws.onmessage = (e) => {
      try {
        onMessage(JSON.parse(String(e.data)) as FeedMessage);
      } catch {
        /* ignore malformed frames */
      }
    };
    ws.onclose = (e) => {
      onStatus?.('closed');
      if (stopped || e.code === 4401) return;
      attempt += 1;
      timer = setTimeout(open, Math.min(15_000, 1000 * 2 ** Math.min(attempt, 4)));
    };
  };
  open();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    ws?.close();
  };
}
