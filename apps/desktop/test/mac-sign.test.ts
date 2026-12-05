import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { macSigningPlan } = require('../scripts/mac-sign.cjs') as { macSigningPlan: (env: Record<string, string>) => any };

const KEY = { APPLE_API_KEY: '/keys/AuthKey.p8', APPLE_API_KEY_ID: 'ABC123', APPLE_API_ISSUER: 'issuer-uuid' };
const APPLE = { APPLE_ID: 'me@example.com', APPLE_APP_SPECIFIC_PASSWORD: 'pw', APPLE_TEAM_ID: 'TEAM123456' };

describe('macSigningPlan (IDEA-1401)', () => {
  it('no env: ad-hoc, not signed with an identity, not notarized, no warnings (unsigned builds keep working)', () => {
    expect(macSigningPlan({})).toEqual({ identity: null, signed: false, notarize: null, warnings: [] });
  });
  it('CSC_NAME signs; the API key is preferred for notarization', () => {
    const plan = macSigningPlan({ CSC_NAME: 'Developer ID Application: Jane (TEAM123456)', ...KEY, ...APPLE });
    expect(plan).toMatchObject({ signed: true, notarize: 'api-key', warnings: [] });
  });
  it('falls back to the Apple ID set when no API key is set', () => {
    expect(macSigningPlan({ CSC_NAME: 'Developer ID Application: Jane', ...APPLE }).notarize).toBe('apple-id');
  });
  it('a partial credential set is reported by variable name and not notarized', () => {
    const plan = macSigningPlan({ CSC_NAME: 'Developer ID Application: Jane', APPLE_API_KEY: '/k.p8', APPLE_API_KEY_ID: 'X' });
    expect(plan.notarize).toBeNull();
    expect(plan.warnings).toEqual(['Notarization skipped: incomplete credentials (missing APPLE_API_ISSUER).']);
  });
  it('credentials without a signing identity do not notarize; CSC_NAME=- is ad-hoc and warns', () => {
    expect(macSigningPlan({ ...KEY }).notarize).toBeNull();
    const adhoc = macSigningPlan({ CSC_NAME: '-', ...KEY });
    expect(adhoc).toMatchObject({ signed: false, notarize: null });
    expect(adhoc.warnings[0]).toContain('ad-hoc');
  });
  it('never puts a secret value into a warning', () => {
    const secret = 'super-secret-password-value';
    const plan = macSigningPlan({ CSC_NAME: 'Developer ID Application: Jane', APPLE_APP_SPECIFIC_PASSWORD: secret });
    expect(JSON.stringify(plan)).not.toContain(secret);
  });
});
