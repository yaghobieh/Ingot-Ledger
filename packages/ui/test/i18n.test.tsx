import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CHANGE_STATUS, FINDING_STATES, LICENSE_ACTION, RANGES, SAMPLE, SOURCE_LABEL } from '@ingot-ledger/core';
import { ChangeScreen, DEFAULT_INCLUDE, LicensesScreen, LocaleProvider, MESSAGE_ROWS, OverviewScreen, ReportsScreen, Shell, SignInScreen, THEME_OPTIONS, NAV, detectLocale, dirOf, formatWhen, hasMessage, makeT, parseLocalePref, resolveLocale, tServerMessage, type Locale } from '@ingot-ledger/ui';

const noop = () => undefined;
const inLocale = (locale: Locale, node: React.ReactElement) => renderToStaticMarkup(<LocaleProvider locale={locale}>{node}</LocaleProvider>);
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('the message table', () => {
  it('has every sentence once, in all three languages, with the same values in each', () => {
    const seen = new Set<string>();
    for (const [en, es, he] of MESSAGE_ROWS) {
      expect(seen.has(en), `duplicate: ${en}`).toBe(false);
      seen.add(en);
      expect(es.trim(), en).not.toBe('');
      expect(he.trim(), en).not.toBe('');
      expect(placeholders(es), `es: ${en}`).toEqual(placeholders(en));
      expect(placeholders(he), `he: ${en}`).toEqual(placeholders(en));
    }
  });
  it('Hebrew rows contain Hebrew letters, except names that stay as they are', () => {
    const stays = new Set(['SBOM', 'Commit', 'Prompt', 'Pull request #{n}', 'pull request #{n}']);
    for (const [en, , he] of MESSAGE_ROWS) if (!stays.has(en)) expect(he, en).toMatch(/[֐-׿]/);
  });
  it('covers every sentence the screens pass to t()', () => {
    const dirs = [fileURLToPath(new URL('../src', import.meta.url)), fileURLToPath(new URL('../../../apps/desktop/src/renderer', import.meta.url))];
    const missing: string[] = [];
    for (const dir of dirs) {
      for (const name of readdirSync(dir).filter((f) => /\.tsx?$/.test(f) && !f.startsWith('i18n'))) {
        const text = readFileSync(join(dir, name), 'utf8');
        for (const m of text.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)) if (!hasMessage(m[1]!.replace(/\\'/g, "'"))) missing.push(`${name}: ${m[1]}`);
        // The two sentences chosen inside one t(cond ? 'a' : 'b') call.
        for (const m of text.matchAll(/\bt\([^()]*\?\s*'((?:[^'\\]|\\.)*)'\s*:\s*'((?:[^'\\]|\\.)*)'/g)) for (const s of [m[1]!, m[2]!]) if (!hasMessage(s)) missing.push(`${name}: ${s}`);
      }
    }
    expect(missing).toEqual([]);
  });
  it('covers the labels the core and the theme switch hold', () => {
    const labels = [...RANGES.map((r) => r.label), ...FINDING_STATES.map((s) => s.label), ...Object.values(CHANGE_STATUS).map((s) => s.label), ...Object.values(LICENSE_ACTION).map((a) => a.label), ...Object.values(SOURCE_LABEL).filter((s) => !['Zaprex', 'Ingot Review'].includes(s)), ...THEME_OPTIONS.map((o) => o.label), ...NAV.map((n) => n.label), 'Sealed in the record', 'Unknown agent', 'Not checked', 'Reviewed', 'Approved', 'Reviewed and approved', 'Waiting'];
    expect(labels.filter((l) => !hasMessage(l))).toEqual([]);
  });
});

describe('language and direction', () => {
  it('follows the first language of the system the app has, English otherwise', () => {
    expect(detectLocale(['he-IL', 'en-US'])).toBe('he');
    expect(detectLocale(['iw'])).toBe('he');
    expect(detectLocale(['fr-FR', 'es-MX', 'en'])).toBe('es');
    expect(detectLocale(['fr-FR', 'de'])).toBe('en');
    expect(detectLocale([])).toBe('en');
  });
  it('a stored choice wins over the system, and junk means the system', () => {
    expect(resolveLocale(parseLocalePref('es'), ['he'])).toBe('es');
    expect(resolveLocale(parseLocalePref('nope'), ['he'])).toBe('he');
  });
  it('only Hebrew runs right to left', () => {
    expect([dirOf('en'), dirOf('es'), dirOf('he')]).toEqual(['ltr', 'ltr', 'rtl']);
  });
  it('fills values and falls back to English for an unknown sentence', () => {
    expect(makeT('es')('{n}% match', { n: 90 })).toBe('90% de coincidencia');
    expect(makeT('he')('Something new {x}', { x: 1 })).toBe('Something new 1');
  });
});

describe('screens in Spanish and Hebrew', () => {
  const shell = (l: Locale) => inLocale(l, <Shell active="overview" org="acme" chainOk onSignOut={noop} theme="system" onTheme={noop} localePref="system" onLocale={noop}><p>x</p></Shell>);
  it('the window turns right to left in Hebrew, with Hebrew names, and stays left to right in Spanish', () => {
    expect(shell('he')).toContain('dir="rtl"');
    expect(shell('he')).toContain('>סקירה</a>');
    expect(shell('he')).toContain('הרשומה תקינה');
    expect(shell('es')).toContain('dir="ltr"');
    expect(shell('es')).toContain('>Resumen</a>');
    expect(shell('es')).toContain('Cerrar sesión');
  });
  it('the language switch names each language in its own language', () => {
    const html = shell('he');
    for (const name of ['English', 'Español', 'עברית']) expect(html).toContain(`>${name}<`);
  });
  it('the overview, licenses and reports speak the language (real data, so no sample text is mixed in)', () => {
    const real = { ...SAMPLE, sample: false, changes: [], repos: [], findings: [] };
    expect(inLocale('he', <OverviewScreen data={real} range="30d" onRange={noop} />)).toContain('עדיין לא נרשם דבר.');
    expect(inLocale('es', <OverviewScreen data={SAMPLE} range="30d" onRange={noop} />)).toContain('Cambios con IA');
    expect(inLocale('es', <LicensesScreen findings={[]} filter="open" onFilter={noop} real notIncluded="Included from Gold." />)).toContain('La revisión de licencias no está en tu plan. Incluido desde Gold.');
    expect(inLocale('he', <ReportsScreen data={real} range="30d" include={DEFAULT_INCLUDE} onInclude={noop} onExport={noop} />)).toContain('אין רשומות לייצוא');
  });
  it('a change translates its title, its source and its timeline lines', () => {
    const change = { ...SAMPLE.changes[0]!, title: 'Pull request #412', source: 'Review tray', timeline: [{ text: 'Recorded from Review tray, approved', at: '12-01 09:00' }] };
    const he = inLocale('he', <ChangeScreen change={change} />);
    expect(he).toContain('נרשם מ-מגש סקירה, אושר');
    expect(he).toContain('Pull request #412');
    expect(inLocale('es', <ChangeScreen change={change} />)).toContain('Registrado desde Bandeja de revisión, aprobado');
  });
  it('the sign-in screen and its errors', () => {
    expect(inLocale('he', <SignInScreen onSignIn={noop} error="Sign-in was cancelled." />)).toContain('הכניסה בוטלה.');
    expect(inLocale('es', <SignInScreen onSignIn={noop} />)).toContain('Iniciar sesión con Ingot');
  });
});

describe('messages the main process writes in English', () => {
  const he = makeT('he');
  it('known sentences are translated, with their values', () => {
    expect(tServerMessage(he, 'acme/shop has no records yet.')).toBe('במאגר acme/shop עדיין אין רשומות.');
    expect(tServerMessage(he, 'The record chain of acme/shop is broken at record 3. A report cannot be signed.')).toContain('acme/shop');
    expect(tServerMessage(makeT('es'), 'Signed reports is not in your plan. Included from Gold.')).toBe('Los informes firmados no está en tu plan. Incluido desde Gold.');
    expect(tServerMessage(makeT('es'), 'Saved 2 files: a.json, a.pdf')).toBe('Guardados 2 archivos: a.json, a.pdf');
    expect(tServerMessage(makeT('es'), 'Saved a.json The license findings were left out: the Ingot server does not take them yet.')).toBe('Guardado a.json Los hallazgos de licencias se dejaron fuera: el servidor de Ingot aún no los admite.');
    expect(tServerMessage(makeT('es'), 'The Ingot server refused to sign (boom).')).toBe('El servidor de Ingot se negó a firmar (boom).');
  });
  it('an unknown sentence is shown as it is, not guessed', () => {
    expect(tServerMessage(he, 'Something nobody wrote a translation for.')).toBe('Something nobody wrote a translation for.');
  });
});

describe('right to left styles', () => {
  const css = readFileSync(fileURLToPath(new URL('../src/styles.css', import.meta.url)), 'utf8');
  it('uses start and end instead of left and right, and turns the arrows around', () => {
    expect(css).not.toMatch(/border-(left|right):/);
    expect(css).not.toMatch(/text-align: (left|right)/);
    expect(css).toMatch(/\[dir='rtl'\] \.lg-row__chev/);
  });
});

describe('times in the person\'s own language and zone', () => {
  it('formats a record time per language and zone, and leaves a non-date alone', () => {
    expect(formatWhen('en', '2026-12-04T10:00:00Z', 'UTC')).toMatch(/Dec 4, 2026.*10:00/);
    expect(formatWhen('es', '2026-12-04T10:00:00Z', 'Asia/Jerusalem')).toMatch(/4 dic 2026.*12:00/);
    expect(formatWhen('he', '2026-12-04T10:00:00Z', 'Asia/Jerusalem')).toMatch(/2026/);
    expect(formatWhen('en', 'not a date')).toBe('not a date');
  });
  it('the change screen shows the timeline in that format when the record has a full time, and the fixed text otherwise', () => {
    const base = SAMPLE.changes[0]!;
    const withIso = { ...base, timeline: [{ text: 'Recorded from Review tray', at: '12-04 10:00', iso: '2026-12-04T10:00:00Z' }] };
    expect(inLocale('en', <ChangeScreen change={withIso} />)).toContain('2026');
    expect(inLocale('en', <ChangeScreen change={withIso} />)).not.toContain('12-04 10:00');
    expect(inLocale('en', <ChangeScreen change={{ ...base, timeline: [{ text: 'x', at: '08:00' }] }} />)).toContain('08:00');
  });
});
