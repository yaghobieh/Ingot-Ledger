import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Shell, parseTheme, resolveTheme } from '@ingot-ledger/ui';

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');

/** The custom properties of one block: `:root { ... }` (light) or `:root[data-theme='dark'] { ... }`. */
const vars = (selector: string): Record<string, string> => {
  const start = css.indexOf(`${selector} {`);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  return Object.fromEntries([...body.matchAll(/(--[a-z-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
};
const light = vars(':root');
const dark = vars(":root[data-theme='dark']");

const luminance = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

describe('theme choice', () => {
  it('follows the OS only on "system"', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });
  it('treats a stored value it does not know as "system"', () => {
    expect(parseTheme('dark')).toBe('dark');
    expect(parseTheme('light')).toBe('light');
    for (const raw of [null, undefined, '', 'blue', 3]) expect(parseTheme(raw)).toBe('system');
  });
});

describe('the dark palette', () => {
  it('defines the same colors as the light one, with different values where it matters', () => {
    const colors = Object.keys(light).filter((k) => /^#/.test(light[k]!));
    expect(colors.length).toBeGreaterThan(15);
    for (const key of ['--bg', '--sidebar', '--text', '--muted', '--hairline', '--accent', '--segment', '--segment-on', '--selected', '--chip', '--button', '--button-text', '--ok', '--bad', '--idle']) {
      expect(dark[key], key).toBeDefined();
      expect(dark[key], key).not.toBe(light[key]);
    }
  });
  // [what, foreground, background, minimum in light, minimum in dark]. WCAG AA for small text is 4.5.
  // The approved brand blue #3D6BFF on white is 4.43:1, a hair under AA for 14px links. It is the color John approved (IDEA-1417),
  // so it is pinned here at 4.4 and raised to 4.5 only by a design decision (a slightly deeper blue for text).
  it.each([
    ['text on the page', '--text', '--bg', 7, 7],
    ['grey text on the page', '--muted', '--bg', 4.5, 4.5],
    ['grey text on the sidebar', '--muted', '--sidebar', 4.5, 4.5],
    ['links on the page', '--accent', '--bg', 4.4, 4.5],
    ['button label', '--button-text', '--button', 7, 7],
  ])('%s has enough contrast, light and dark', (_name, fg, bg, minLight, minDark) => {
    expect(contrast(light[fg]!, light[bg]!), `light ${fg}/${bg}`).toBeGreaterThanOrEqual(minLight);
    expect(contrast(dark[fg]!, dark[bg]!), `dark ${fg}/${bg}`).toBeGreaterThanOrEqual(minDark);
  });
});

describe('Shell appearance switch', () => {
  it('shows System, Light and Dark with the current choice pressed', () => {
    const html = renderToStaticMarkup(<Shell active="overview" org="acme" chainOk theme="dark" onTheme={() => undefined}><p>x</p></Shell>);
    expect(html).toContain('aria-label="Appearance"');
    expect(html).toMatch(/aria-pressed="true">Dark</);
    expect(html).toMatch(/aria-pressed="false">System</);
  });
  it('is not drawn without a handler', () => {
    expect(renderToStaticMarkup(<Shell active="overview" org="acme" chainOk><p>x</p></Shell>)).not.toContain('Appearance');
  });
});
