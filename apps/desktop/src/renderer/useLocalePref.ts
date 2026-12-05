import { useCallback, useEffect, useState } from 'react';
import { LOCALE_STORAGE_KEY, dirOf, parseLocalePref, resolveLocale, type Locale, type LocalePref } from '@ingot-ledger/ui';

const stored = (): LocalePref => {
  try {
    return parseLocalePref(window.localStorage.getItem(LOCALE_STORAGE_KEY));
  } catch {
    return 'system';
  }
};

const languages = (): readonly string[] => (navigator.languages?.length ? navigator.languages : [navigator.language]);

/** Puts the language and the direction on <html>, so the whole window (scrollbars, form controls) follows it. */
export function applyLocale(locale: Locale): void {
  document.documentElement.lang = locale;
  document.documentElement.dir = dirOf(locale);
}

/**
 * The language: the system's by default, with no setting needed (English when the system's is not one the app has); a person can pick another,
 * which is kept in this window's storage (not a secret).
 */
export function useLocalePref(): { pref: LocalePref; locale: Locale; setPref: (pref: LocalePref) => void } {
  const [pref, setPrefState] = useState<LocalePref>(stored);
  const locale = resolveLocale(pref, languages());
  useEffect(() => applyLocale(locale), [locale]);
  const setPref = useCallback((next: LocalePref) => {
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      /* storage can be unavailable; the choice then lasts until the window closes */
    }
    setPrefState(next);
  }, []);
  return { pref, locale, setPref };
}
