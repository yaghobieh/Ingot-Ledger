import type { LedgerData } from '@ingot-ledger/core';
import type { T } from './i18n';

/**
 * The "open license flags" figure. A plain number when the license check ran over every change, or over some (then `flagsNote` says how many);
 * "—" when over none. A count over unchecked changes would read as "0 flags" about something nobody checked.
 */
export function flagsText(data: LedgerData, open: number): string {
  if (data.licenseChecked !== false) return String(open);
  return (data.licenseCoverage?.checked ?? 0) > 0 ? String(open) : '—';
}

/** "2 of 5 checked" when only some changes were license-checked; undefined otherwise. */
export function flagsNote(t: T, data: LedgerData): string | undefined {
  const c = data.licenseCoverage;
  return data.licenseChecked === false && c && c.checked > 0 ? t('{checked} of {total} checked', { checked: c.checked, total: c.total }) : undefined;
}
