import { readFileSync } from 'node:fs';
import Ajv2019 from 'ajv/dist/2019.js';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { describe, expect, it } from 'vitest';
import { readLockfile } from '../src/lockfiles.js';
import { toCycloneDx, toSpdx, type SbomComponent, type SbomInput } from '../src/sbom.js';

const schema = (n: string): any => JSON.parse(readFileSync(new URL(`./schemas/${n}`, import.meta.url), 'utf8'));
const fx = (n: string): string => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');

// Official CycloneDX 1.5 schema (draft-07) with the two schemas it points at.
const cdx = new Ajv({ strict: false, allErrors: true });
addFormats(cdx);
cdx.addSchema(schema('spdx.schema.json'));
cdx.addSchema(schema('jsf-0.82.schema.json'));

// Official SPDX 2.3.1 schema (draft 2019-09).
const spdx = new Ajv2019({ strict: false, allErrors: true });
addFormats(spdx);

// Formats ajv-formats does not know. They only matter for fields Ledger does not write.
const loose = ['iri-reference', 'iri', 'idn-email', 'idn-hostname'];
for (const f of loose) { cdx.addFormat(f, true); spdx.addFormat(f, true); }

const validateCdx = cdx.compile(schema('bom-1.5.schema.json'));
const validateSpdx = spdx.compile(schema('spdx-2.3.schema.json'));

const errors = (v: { errors?: unknown }): string => JSON.stringify(v.errors, null, 1);

const base = (components: SbomComponent[]): SbomInput => ({ repo: 'acme/shop', release: '2.4.0', createdAt: '2026-12-05T10:00:00Z', id: '3e671687-395b-41f5-a30f-a58921a69b79', components });

const fromLocks = (): SbomComponent[] => [
  ...readLockfile('package-lock.json', fx('package-lock.json')),
  ...readLockfile('pnpm-lock.yaml', fx('pnpm-lock-v9.yaml')),
  ...readLockfile('yarn.lock', fx('yarn-berry.lock')),
  // made by the real package managers, with an alias
  ...readLockfile('yarn.lock', fx('yarn4-real.lock')),
  ...readLockfile('yarn.lock', fx('yarn1-real.lock')),
  ...readLockfile('package-lock.json', fx('npm-real-lock.json')),
  ...readLockfile('pnpm-lock.yaml', fx('pnpm-real-lock-v9.yaml')),
];

describe('exports validate against the official schemas', () => {
  it('CycloneDX 1.5 and SPDX 2.3: components read from real lock files', () => {
    const input = base(fromLocks());
    expect(validateCdx(toCycloneDx(input)), errors(validateCdx)).toBe(true);
    expect(validateSpdx(toSpdx(input)), errors(validateSpdx)).toBe(true);
  });

  it('with licenses, a hash, a change link and a scoped package', () => {
    const input = base([
      { name: 'lodash', version: '4.17.21', ecosystem: 'npm', license: 'MIT', sha256: 'ab'.repeat(32), changeId: 'chg-412' },
      { name: '@scope/pkg', version: '1.0.0', ecosystem: 'npm', license: 'GPLv3' },
      { name: 'dual', version: '1.0.0', ecosystem: 'npm', license: 'Apache 2.0' },
    ]);
    expect(validateCdx(toCycloneDx(input)), errors(validateCdx)).toBe(true);
    expect(validateSpdx(toSpdx(input)), errors(validateSpdx)).toBe(true);
  });

  it('a license that is not an SPDX id and an SPDX expression', () => {
    const input = base([
      { name: 'odd', version: '1.0.0', ecosystem: 'npm', license: 'Some Custom License v2' },
      { name: 'either', version: '1.0.0', ecosystem: 'npm', license: '(MIT OR Apache-2.0)' },
      { name: 'old', version: '1.0.0', ecosystem: 'npm', license: 'SEE LICENSE IN LICENSE.txt' },
    ]);
    expect(validateCdx(toCycloneDx(input)), errors(validateCdx)).toBe(true);
    expect(validateSpdx(toSpdx(input)), errors(validateSpdx)).toBe(true);
  });

  it('an empty SBOM', () => {
    expect(validateCdx(toCycloneDx(base([]))), errors(validateCdx)).toBe(true);
    expect(validateSpdx(toSpdx(base([]))), errors(validateSpdx)).toBe(true);
  });
});

describe('the validators are real', () => {
  it('reject a broken CycloneDX and a broken SPDX document', () => {
    const bom: any = toCycloneDx(base(fromLocks()));
    bom.specVersion = 'nine';
    delete bom.components[0].name;
    expect(validateCdx(bom)).toBe(false);
    const doc: any = toSpdx(base(fromLocks()));
    delete doc.spdxVersion;
    doc.packages[1].filesAnalyzed = 'yes';
    expect(validateSpdx(doc)).toBe(false);
  });
});
