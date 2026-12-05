import { describe, expect, it } from 'vitest';
import { SAMPLE, changeMeta, inRange, licenseAction, overviewStats } from '@ingot-ledger/core';

describe('licenseAction (the policy on the license screen)', () => {
  it.each([
    ['GPL-3.0', 'blocks_release'],
    ['GPL-2.0-only', 'blocks_release'],
    ['AGPL-3.0', 'blocks_release'],
    ['LGPL-2.1', 'needs_legal'],
    ['MPL-2.0', 'needs_legal'],
    ['MIT', 'ok'],
    ['Apache-2.0', 'ok'],
  ])('%s -> %s', (license, action) => expect(licenseAction(license)).toBe(action));
});

describe('overview numbers', () => {
  it('count the changes in range, and only the open findings of those changes', () => {
    expect(inRange(SAMPLE.changes, '7d').map((c) => c.id)).toEqual(['c412', 'c77', 'c80']);
    expect(inRange(SAMPLE.changes, '30d')).toHaveLength(4);
    expect(overviewStats(inRange(SAMPLE.changes, '30d'), SAMPLE.findings)).toEqual({ changes: 4, reviewedPct: 75, openFlags: 3, fullRecordPct: 75 });
    // The 7-day range has no change c418, so its GPL finding is not counted.
    expect(overviewStats(inRange(SAMPLE.changes, '7d'), SAMPLE.findings)).toMatchObject({ changes: 3, openFlags: 2 });
  });
  it('are zero, not NaN, with no changes', () => {
    expect(overviewStats([], [])).toEqual({ changes: 0, reviewedPct: 0, openFlags: 0, fullRecordPct: 0 });
  });
});

describe('changeMeta', () => {
  it('joins repo, PR, model and source, leaving out what a change does not have', () => {
    expect(changeMeta(SAMPLE.changes[0]!)).toBe('acme/shop · #412 · Blaze · IDE agent');
    expect(changeMeta(SAMPLE.changes[3]!)).toBe('acme/billing · #80 · Security autofix');
  });
});
