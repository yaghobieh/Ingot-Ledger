import type { LedgerEntitlementsInfo, LedgerFeature, LedgerTier } from './model.js';

/**
 * The plans and what they include (John's tiers, IDEA-1428; the server decides, this only words it). Bronze is a preview, Silver is Lite,
 * Gold is the full Ledger for one person, Platinum is the team's, Enterprise adds your own signing key and an export for audit tools.
 */
export const TIER_LABEL: Record<LedgerTier, string> = { preview: 'Bronze', lite: 'Silver', full: 'Gold', team: 'Platinum', enterprise: 'Enterprise' };

/** The first plan that includes each feature. */
const FIRST: Record<LedgerFeature, LedgerTier> = {
  record: 'lite',
  sbom: 'lite',
  licenseCheck: 'full',
  signedReport: 'full',
  pdf: 'full',
  teamChain: 'team',
  adminView: 'team',
  ownKey: 'enterprise',
  auditExport: 'enterprise',
};

/** Whether the plan includes a feature. With no entitlements (the sample, an older server) nothing is limited. */
export const includes = (e: LedgerEntitlementsInfo | undefined, feature: LedgerFeature): boolean => (e ? e[feature] : true);

/** "Included from Gold." for a feature the plan lacks; undefined when it has it. */
export function needsPlan(e: LedgerEntitlementsInfo | undefined, feature: LedgerFeature): string | undefined {
  return includes(e, feature) ? undefined : `Included from ${TIER_LABEL[FIRST[feature]]}.`;
}
