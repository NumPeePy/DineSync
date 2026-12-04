import type { ThemePreference } from '../types/dinesync';

export const THEME_STORAGE_KEY = 'dinesync_theme_v1';
export const DEFAULT_THEME: ThemePreference = 'dark';

export type ResolvedTheme = 'dark' | 'light';

export function isValidThemePreference(val: unknown): val is ThemePreference {
  return val === 'dark' || val === 'light' || val === 'system';
}

export function getStoredThemePreference(
  storage: Pick<Storage, 'getItem'> | null | undefined =
    typeof window !== 'undefined' ? window.localStorage : null
): ThemePreference {
  try {
    const raw = storage?.getItem(THEME_STORAGE_KEY);
    return isValidThemePreference(raw) ? raw : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function setStoredThemePreference(
  pref: ThemePreference,
  storage: Pick<Storage, 'setItem'> | null | undefined =
    typeof window !== 'undefined' ? window.localStorage : null
): void {
  try {
    storage?.setItem(THEME_STORAGE_KEY, pref);
  } catch {
    // ignore storage errors in private browsing
  }
}

export function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return true;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function resolveTheme(
  preference: ThemePreference,
  systemPrefersDark: boolean = getSystemPrefersDark()
): ResolvedTheme {
  if (preference === 'light') return 'light';
  if (preference === 'dark') return 'dark';
  return systemPrefersDark ? 'dark' : 'light';
}

export function applyThemeToDocument(
  preference: ThemePreference,
  systemPrefersDark: boolean = getSystemPrefersDark()
): ResolvedTheme {
  const resolved = resolveTheme(preference, systemPrefersDark);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.setAttribute('data-theme', resolved);
    root.setAttribute('data-theme-preference', preference);
    if (resolved === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.style.colorScheme = resolved;
  }
  return resolved;
}
