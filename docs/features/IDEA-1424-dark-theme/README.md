# IDEA-1424: dark theme

The canvas (IDEA-1417) is light only, so the dark palette is new design in the same quiet, Apple-like language: near-black page, slightly lighter sidebar, hairlines instead of shadows, blue only as an accent, status dots unchanged in meaning.

| Token | Light | Dark |
| --- | --- | --- |
| page `--bg` | `#FFFFFF` | `#1C1C1E` |
| sidebar `--sidebar` | `#F5F5F7` | `#262628` |
| text `--text` / `--muted` | `#1D1D1F` / `#6E6E73` | `#F5F5F7` / `#98989D` |
| hairline `--hairline` | `#E5E5EA` | `#3A3A3C` |
| accent `--accent` | `#3D6BFF` | `#6E93FF` |
| primary button | `#1D1D1F` on white text | `#F5F5F7` with dark text |

Everything is a CSS variable in `packages/ui/src/styles.css`; dark only swaps the values under `:root[data-theme='dark']`. The report preview page stays white in both themes: it is a document.

## How it works

- A segmented control at the bottom of the sidebar: **System / Light / Dark**. System follows the OS live (`prefers-color-scheme`).
- The choice is kept in the window's `localStorage` (`ledger.theme`). It is not a secret and nothing else is stored. An unknown stored value means System.
- `data-theme` on `<html>` is always the resolved theme, so there is one dark CSS block and no flash of the wrong theme.
- The logo has a near-black tile for dark surfaces: `assets/brand/ledger-logo-dark.svg`.

## Tests

`packages/ui/test/theme.test.tsx`: the choice rules, that dark defines every color of light, and WCAG contrast of text, grey text, links and the button in both themes.

**Open point for design:** the approved brand blue `#3D6BFF` on white is 4.43:1, a hair under WCAG AA (4.5) for small link text. It is the approved color, so the test pins it at 4.4 for light; a slightly deeper blue for text would clear AA. The dark accent passes.

## Screenshots

| Overview | One AI change |
| --- | --- |
| ![](overview-dark.png) | ![](change-dark.png) |

| Licenses | Reports |
| --- | --- |
| ![](licenses-dark.png) | ![](reports-dark.png) |

| Sign-in | Light, with the appearance switch |
| --- | --- |
| ![](sign-in-dark.png) | ![](overview-light-with-switch.png) |
