import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type Theme = 'system' | 'light' | 'dark';
export const FONT_SCALES = [1, 1.15, 1.3] as const;

interface PrefsState {
  theme: Theme;
  fontScale: number;
  setTheme: (t: Theme) => void;
  setFontScale: (s: number) => void;
}

export function applyPrefs(theme: Theme, fontScale: number) {
  if (typeof document === 'undefined') return;
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.style.setProperty('--font-scale', String(fontScale));
}

export const usePrefs = create<PrefsState>()(
  persist(
    (set, get) => ({
      theme: 'system',
      fontScale: 1,
      setTheme: (theme) => {
        set({ theme });
        applyPrefs(theme, get().fontScale);
      },
      setFontScale: (fontScale) => {
        set({ fontScale });
        applyPrefs(get().theme, fontScale);
      },
    }),
    { name: 'stillhot-prefs' },
  ),
);
