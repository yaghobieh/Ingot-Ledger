import { describe, expect, it } from 'vitest';
import { TIER_LABEL, includes, needsPlan } from '../src/entitlements.js';
import type { LedgerEntitlementsInfo } from '../src/model.js';

const base = { record: false, sbom: false, licenseCheck: false, signedReport: false, pdf: false, teamChain: false, adminView: false, ownKey: false, auditExport: false };
const silver: LedgerEntitlementsInfo = { ...base, tier: 'lite', label: 'Silver', record: true, sbom: true };

describe('plans in the app (IDEA-1450)', () => {
  it('names the plans as John did', () => {
    expect(Object.values(TIER_LABEL)).toEqual(['Bronze', 'Silver', 'Gold', 'Platinum', 'Enterprise']);
  });
  it('with no entitlements nothing is limited (the sample, an older server)', () => {
    expect(includes(undefined, 'signedReport')).toBe(true);
    expect(needsPlan(undefined, 'ownKey')).toBeUndefined();
  });
  it('says the first plan that has what is missing', () => {
    expect(needsPlan(silver, 'sbom')).toBeUndefined();
    expect(needsPlan(silver, 'signedReport')).toBe('Included from Gold.');
    expect(needsPlan(silver, 'pdf')).toBe('Included from Gold.');
    expect(needsPlan(silver, 'licenseCheck')).toBe('Included from Gold.');
    expect(needsPlan(silver, 'adminView')).toBe('Included from Platinum.');
    expect(needsPlan(silver, 'ownKey')).toBe('Included from Enterprise.');
    expect(needsPlan({ ...base, tier: 'preview', label: 'Bronze' }, 'record')).toBe('Included from Silver.');
  });
});
