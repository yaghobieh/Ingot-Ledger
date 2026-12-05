import type { FindingState, LedgerChange, LicenseFinding, Tone } from './model.js';

export type RangeKey = '7d' | '30d' | 'quarter' | 'all';
export const RANGES: { key: RangeKey; label: string; days: number }[] = [
  { key: '7d', label: '7 days', days: 7 },
  { key: '30d', label: '30 days', days: 30 },
  { key: 'quarter', label: 'Quarter', days: 92 },
  // Without it a change older than a quarter could not be seen anywhere.
  { key: 'all', label: 'All time', days: Number.POSITIVE_INFINITY },
];

export const FINDING_STATES: { key: FindingState; label: string }[] = [
  { key: 'open', label: 'Open' },
  { key: 'accepted', label: 'Accepted' },
  { key: 'rewritten', label: 'Rewritten' },
];

/** The policy of the license screen: GPL and AGPL block a release, LGPL and MPL need a legal note, anything else is fine. */
export type LicenseAction = 'blocks_release' | 'needs_legal' | 'ok';
export function licenseAction(license: string): LicenseAction {
  const id = license.toUpperCase();
  // LGPL and AGPL contain "GPL": test the weak ones first.
  if (id.startsWith('LGPL') || id.startsWith('MPL')) return 'needs_legal';
  if (id.startsWith('GPL') || id.startsWith('AGPL')) return 'blocks_release';
  return 'ok';
}

export const LICENSE_ACTION: Record<LicenseAction, { label: string; tone: Tone }> = {
  blocks_release: { label: 'Blocks release', tone: 'bad' },
  needs_legal: { label: 'Needs legal', tone: 'warn' },
  ok: { label: 'Allowed', tone: 'ok' },
};

const pct = (part: number, whole: number): number => (whole === 0 ? 0 : Math.round((part / whole) * 100));

export interface OverviewStats {
  changes: number;
  reviewedPct: number;
  openFlags: number;
  fullRecordPct: number;
}

export const inRange = (changes: readonly LedgerChange[], range: RangeKey): LedgerChange[] => {
  const days = RANGES.find((r) => r.key === range)?.days ?? 30;
  return changes.filter((c) => c.ageDays <= days);
};

/** The four numbers on top of the overview, for the changes in range. Flags count the open findings of those changes. */
export function overviewStats(changes: readonly LedgerChange[], findings: readonly LicenseFinding[]): OverviewStats {
  const ids = new Set(changes.map((c) => c.id));
  return {
    changes: changes.length,
    reviewedPct: pct(changes.filter((c) => c.reviewed).length, changes.length),
    openFlags: findings.filter((f) => f.state === 'open' && ids.has(f.changeId)).length,
    fullRecordPct: pct(changes.filter((c) => c.fullRecord).length, changes.length),
  };
}

/** "acme/shop · #412 · Blaze · IDE agent": the grey line under a change. */
export const changeMeta = (c: LedgerChange): string => [c.repo, c.pr !== undefined ? `#${c.pr}` : undefined, c.model, c.source].filter(Boolean).join(' · ');
