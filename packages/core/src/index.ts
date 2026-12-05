/** Ingot Ledger: an audit-ready record of every AI-made change. Shared types and rules of the app. */
export const PRODUCT = { name: 'Ingot Ledger', short: 'Ledger', tagline: 'Every AI-made change, who approved it, and what it contains.' } as const;

export * from './model.js';
export * from './rules.js';
export { SAMPLE } from './sample.js';
export * from './license.js';
export * from './sbom.js';
export * from './capture.js';
export * from './lockfiles.js';
export * from './ledger-data.js';
export * from './corpus.js';
export * from './pdf.js';
export * from './entitlements.js';
