import { useSyncExternalStore } from 'react';

/** The user's choice. "system" follows the device. public/theme.js applies it before the first paint. */
export type Theme = 'system' | 'light' | 'dark';

const NAME = 'payflow.theme';
const deviceIsDark = matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();

function read(): Theme {
  const saved = localStorage.getItem(NAME);
  return saved === 'light' || saved === 'dark' ? saved : 'system';
}

function apply() {
  const theme = read();
  document.documentElement.classList.toggle('dark', theme === 'dark' || (theme === 'system' && deviceIsDark.matches));
  listeners.forEach((notify) => notify());
}

deviceIsDark.addEventListener('change', apply);

export function setTheme(theme: Theme) {
  if (theme === 'system') localStorage.removeItem(NAME);
  else localStorage.setItem(NAME, theme);
  apply();
}

export function useTheme(): Theme {
  return useSyncExternalStore((notify) => {
    listeners.add(notify);
    return () => listeners.delete(notify);
  }, read);
}
