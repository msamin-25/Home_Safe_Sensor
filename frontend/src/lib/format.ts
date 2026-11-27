export function mmss(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

export function minutesText(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return 'a few minutes';
  const m = Math.max(1, Math.round(seconds / 60));
  return m === 1 ? '1 minute' : `${m} minutes`;
}

export function possessive(label: string): string {
  if (label.trim().toLowerCase() === 'you') return 'Your';
  return label.endsWith('s') ? `${label}'` : `${label}'s`;
}

export function clockTime(date: Date): string {
  return date.toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' }).replace('a.m.', 'am').replace('p.m.', 'pm');
}

export function money(v: number, digits = 2): string {
  return v.toLocaleString('en-CA', { style: 'currency', currency: 'CAD', minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function relativeTime(iso: string, now = Date.now()): string {
  const diff = Math.round((now - new Date(iso).getTime()) / 1000);
  if (diff < 45) return 'just now';
  if (diff < 3600) return `${Math.round(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.round(diff / 3600)} h ago`;
  return new Date(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });
}

/** Story clock: sim second → "5:14 pm", starting at `startMinutes` after midnight (default 5:00 pm). */
export function simClock(t: number, startMinutes = 17 * 60): string {
  const total = Math.floor(startMinutes + t / 60);
  const h24 = Math.floor(total / 60) % 24;
  const m = total % 60;
  const h = h24 % 12 || 12;
  return `${h}:${String(m).padStart(2, '0')} ${h24 < 12 ? 'am' : 'pm'}`;
}
