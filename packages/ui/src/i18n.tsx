import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { ROWS } from './i18n.messages';

/** English, Spanish and Hebrew (right to left). The app follows the language of the system; a person can also pick one (IDEA-1458). */
export type Locale = 'en' | 'es' | 'he';
export type LocalePref = 'system' | Locale;

export const LOCALES: readonly Locale[] = ['en', 'es', 'he'];
/** Each language in its own name, so a person finds theirs whatever language the app is in. */
export const LOCALE_NAMES: Record<Locale, string> = { en: 'English', es: 'Español', he: 'עברית' };
export const LOCALE_STORAGE_KEY = 'ledger.locale';

export const dirOf = (locale: Locale): 'ltr' | 'rtl' => (locale === 'he' ? 'rtl' : 'ltr');

/** The first language of the system's list that the app has; English when none. `iw` is the old code of Hebrew. */
export function detectLocale(languages: readonly string[]): Locale {
  for (const raw of languages) {
    const code = raw.toLowerCase().split(/[-_]/)[0];
    if (code === 'he' || code === 'iw') return 'he';
    if (code === 'es') return 'es';
    if (code === 'en') return 'en';
  }
  return 'en';
}

/** What a stored value means; anything unknown is "system". */
export const parseLocalePref = (raw: unknown): LocalePref => (raw === 'en' || raw === 'es' || raw === 'he' ? raw : 'system');
export const resolveLocale = (pref: LocalePref, languages: readonly string[]): Locale => (pref === 'system' ? detectLocale(languages) : pref);

export type Params = Record<string, string | number>;
export type T = (en: string, params?: Params) => string;

const BY_LOCALE: Record<Locale, Map<string, string>> = {
  en: new Map(ROWS.map(([en]) => [en, en])),
  es: new Map(ROWS.map(([en, es]) => [en, es])),
  he: new Map(ROWS.map(([en, , he]) => [en, he])),
};

const fill = (text: string, params?: Params): string => text.replace(/\{(\w+)\}/g, (whole, key: string) => (params && key in params ? String(params[key]) : whole));

/** The text in this language; the English text itself when there is no translation. `{name}` marks a value. */
export const makeT = (locale: Locale): T => (en, params) => fill(BY_LOCALE[locale].get(en) ?? en, params);

/** Whether a sentence has a translation (the tests check that every sentence the screens use does). */
export const hasMessage = (en: string): boolean => BY_LOCALE.es.has(en) && BY_LOCALE.he.has(en);

const Ctx = createContext<{ locale: Locale; t: T }>({ locale: 'en', t: makeT('en') });

export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  const value = useMemo(() => ({ locale, t: makeT(locale) }), [locale]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useT = (): T => useContext(Ctx).t;
export const useLocale = (): Locale => useContext(Ctx).locale;

/** A time in the person's own time zone and language ("Dec 4, 2026, 10:00 AM"); `timeZone` is for tests. Anything that is not a date comes back as it was. */
export function formatWhen(locale: Locale, iso: string, timeZone?: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', ...(timeZone ? { timeZone } : {}) }).format(d);
}

/** "Included from Gold." made by the core in English. */
export function tNote(t: T, note: string | undefined): string {
  const m = note && /^Included from (.+)\.$/.exec(note);
  return m?.[1] ? t('Included from {tier}.', { tier: m[1] }) : (note ?? '');
}

/** The title the core builds from a change id ("Pull request #412", "Zaprex run r42", "Imported audit entry x"). */
export function tChangeTitle(t: T, title: string): string {
  let m = /^Pull request #(\d+)$/.exec(title);
  if (m?.[1]) return t('Pull request #{n}', { n: m[1] });
  m = /^Zaprex run (.+)$/.exec(title);
  if (m?.[1]) return t('Zaprex run {id}', { id: m[1] });
  m = /^Imported audit entry (.+)$/.exec(title);
  if (m?.[1]) return t('Imported audit entry {id}', { id: m[1] });
  return title;
}

/** A timeline line the core builds ("Recorded from Review tray, approved"). */
export function tTimeline(t: T, text: string): string {
  const m = /^Recorded from (.+?)(, approved)?$/.exec(text);
  if (!m?.[1]) return text;
  return t(m[2] ? 'Recorded from {source}, approved' : 'Recorded from {source}', { source: t(m[1]) });
}

/** The grey line under a change: its parts are joined by dots, and the source is the only part with words. */
export const tSource = (t: T, source: string): string => t(source);

/**
 * A sentence the main process wrote in English (export and signing messages). Known sentences are translated; anything else is shown as it is,
 * because a clear English sentence is better than a wrong translation.
 */
const LEFT_OUT = ' The license findings were left out: the Ingot server does not take them yet.';

export function tServerMessage(t: T, message: string): string {
  if (hasMessage(message)) return t(message);
  // "Saved ..." followed by the sentence that says the license findings were left out of the report.
  if (message.endsWith(LEFT_OUT)) return `${tServerMessage(t, message.slice(0, -LEFT_OUT.length))} ${t(LEFT_OUT.trim())}`;
  let m = /^(.+) has no records yet\.$/.exec(message);
  if (m?.[1]) return t('{repo} has no records yet.', { repo: m[1] });
  m = /^The record chain of (.+) is broken at record (\d+)\. A report cannot be signed\.$/.exec(message);
  if (m?.[1] && m[2]) return t('The record chain of {repo} is broken at record {n}. A report cannot be signed.', { repo: m[1], n: m[2] });
  m = /^(The SBOM|The PDF|Signed reports|This) is not in your plan\. (Included from .+\.)$/.exec(message);
  if (m?.[1] && m[2]) return t('{what} is not in your plan. {note}', { what: t(m[1]), note: tNote(t, m[2]) });
  m = /^Saved (\d+) files: (.+)$/.exec(message);
  if (m?.[1] && m[2]) return t('Saved {n} files: {files}', { n: m[1], files: m[2] });
  m = /^Saved (.+)$/.exec(message);
  if (m?.[1]) return t('Saved {file}', { file: m[1] });
  m = /^The Ingot server refused to sign \((.+)\)\.$/.exec(message);
  if (m?.[1]) return t('The Ingot server refused to sign ({code}).', { code: m[1] });
  return message;
}
