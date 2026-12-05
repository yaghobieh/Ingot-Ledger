import { useCallback, useEffect, useState } from 'react';
import { THEME_STORAGE_KEY, parseTheme, resolveTheme, type ThemePref } from '@ingot-ledger/ui';

const DARK_QUERY = '(prefers-color-scheme: dark)';

const stored = (): ThemePref => {
  try {
    return parseTheme(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'system';
  }
};

/** Puts the resolved theme on <html data-theme>. Called before the first paint too, so there is no flash of the wrong theme. */
export function applyTheme(pref: ThemePref): void {
  document.documentElement.dataset.theme = resolveTheme(pref, window.matchMedia(DARK_QUERY).matches);
}

/** The look choice (System, Light, Dark): kept in this window's storage (not a secret), and following the OS while it is "System". */
export function useTheme(): { theme: ThemePref; setTheme: (theme: ThemePref) => void } {
  const [theme, setThemeState] = useState<ThemePref>(stored);

  useEffect(() => {
    applyTheme(theme);
    if (theme !== 'system') return;
    const media = window.matchMedia(DARK_QUERY);
    const on = () => applyTheme('system');
    media.addEventListener('change', on);
    return () => media.removeEventListener('change', on);
  }, [theme]);

  const setTheme = useCallback((next: ThemePref) => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /* storage can be unavailable; the choice then lasts until the window closes */
    }
    setThemeState(next);
  }, []);

  return { theme, setTheme };
}
