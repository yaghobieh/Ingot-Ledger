export type ThemePref = 'system' | 'light' | 'dark';
export type Theme = 'light' | 'dark';

export const THEME_OPTIONS: { key: ThemePref; label: string }[] = [
  { key: 'system', label: 'System' },
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
];

export const THEME_STORAGE_KEY = 'ledger.theme';

/** What a stored value means; anything unknown is "system". */
export const parseTheme = (raw: unknown): ThemePref => (raw === 'light' || raw === 'dark' ? raw : 'system');

/** The theme to draw: the choice, or the OS setting when the choice is "system". */
export const resolveTheme = (pref: ThemePref, systemDark: boolean): Theme => (pref === 'system' ? (systemDark ? 'dark' : 'light') : pref);
