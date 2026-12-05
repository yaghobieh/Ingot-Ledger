import { describe, expect, it } from 'vitest';
import { exportSbom, purlOf, toCycloneDx, toSpdx, unlicensed, type SbomInput } from '../src/sbom.js';

const input: SbomInput = {
  repo: 'acme/shop',
  release: '2.4.0',
  createdAt: '2026-12-05T10:00:00Z',
  id: '3e671687-395b-41f5-a30f-a58921a69b79',
  components: [
    { name: 'lodash', version: '4.17.21', ecosystem: 'npm', license: 'MIT', sha256: 'ab'.repeat(32), changeId: 'chg-412' },
    { name: '@scope/pkg', version: '1.0.0', ecosystem: 'npm', license: 'GPLv3' },
    { name: 'mystery', version: '0.1.0', ecosystem: 'npm' },
    { name: 'lodash', version: '4.17.21', ecosystem: 'npm', license: 'MIT' },
  ],
};

describe('sbom', () => {
  it('builds a package URL, keeping scope slashes readable', () => {
    expect(purlOf(input.components[0]!)).toBe('pkg:npm/lodash@4.17.21');
    expect(purlOf(input.components[1]!)).toBe('pkg:npm/%40scope/pkg@1.0.0');
    expect(purlOf({ name: 'x', version: '1', purl: 'pkg:pypi/x@1' })).toBe('pkg:pypi/x@1');
  });

  it('CycloneDX: header, one entry per package, SPDX licenses, hashes and the change link', () => {
    const bom = toCycloneDx(input) as any;
    expect(bom).toMatchObject({ bomFormat: 'CycloneDX', specVersion: '1.5', serialNumber: 'urn:uuid:3e671687-395b-41f5-a30f-a58921a69b79' });
    expect(bom.components).toHaveLength(3);
    const lodash = bom.components.find((c: any) => c.name === 'lodash');
    expect(lodash.licenses).toEqual([{ license: { id: 'MIT' } }]);
    expect(lodash.hashes[0]).toEqual({ alg: 'SHA-256', content: 'ab'.repeat(32) });
    expect(lodash.properties[0]).toEqual({ name: 'ingot-ledger:change', value: 'chg-412' });
    expect(bom.components.find((c: any) => c.name === '@scope/pkg').licenses[0].license.id).toBe('GPL-3.0-only');
    expect(bom.components.find((c: any) => c.name === 'mystery').licenses).toBeUndefined();
  });

  it('SPDX: document fields, NOASSERTION for unknown licenses, one relationship per package', () => {
    const doc = toSpdx(input) as any;
    expect(doc).toMatchObject({ spdxVersion: 'SPDX-2.3', dataLicense: 'CC0-1.0', SPDXID: 'SPDXRef-DOCUMENT' });
    expect(doc.packages).toHaveLength(4);
    expect(doc.relationships).toHaveLength(3);
    expect(doc.packages.find((p: any) => p.name === 'mystery').licenseDeclared).toBe('NOASSERTION');
    const ids = doc.packages.map((p: any) => p.SPDXID);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id: string) => /^SPDXRef-[A-Za-z0-9.-]+$/.test(id))).toBe(true);
    for (const r of doc.relationships) expect(ids).toContain(r.relatedSpdxElement);
  });

  it('is reproducible whatever the input order', () => {
    const reversed = { ...input, components: [...input.components].reverse() };
    expect(exportSbom('cyclonedx', reversed)).toBe(exportSbom('cyclonedx', input));
    expect(exportSbom('spdx', reversed)).toBe(exportSbom('spdx', input));
    expect(exportSbom('spdx', input).endsWith('}\n')).toBe(true);
  });

  it('counts the components with no license', () => {
    expect(unlicensed(input.components)).toBe(1);
  });
});

describe('duplicates', () => {
  it('merge into one component and keep the hash and change link from either copy', () => {
    const bom = toCycloneDx(input) as any;
    const lodash = bom.components.filter((c: any) => c.name === 'lodash');
    expect(lodash).toHaveLength(1);
    expect(lodash[0].hashes).toBeDefined();
    expect(lodash[0].properties).toBeDefined();
  });
});

describe('license text that is not an SPDX id (found by the schema check)', () => {
  const comps = [
    { name: 'a', version: '1', ecosystem: 'npm', license: 'MIT' },
    { name: 'b', version: '1', ecosystem: 'npm', license: '(MIT OR Apache-2.0)' },
    { name: 'c', version: '1', ecosystem: 'npm', license: 'SEE LICENSE IN LICENSE.txt' },
  ];
  const doc = { ...input, components: comps };
  it('CycloneDX: id for a known id, expression for an expression, name for free text', () => {
    const by = (n: string) => (toCycloneDx(doc) as any).components.find((c: any) => c.name === n).licenses;
    expect(by('a')).toEqual([{ license: { id: 'MIT' } }]);
    expect(by('b')).toEqual([{ expression: '(MIT OR Apache-2.0)' }]);
    expect(by('c')).toEqual([{ license: { name: 'SEE LICENSE IN LICENSE.txt' } }]);
  });
  it('SPDX: a LicenseRef with its text for free text', () => {
    const spdx = toSpdx(doc) as any;
    const c = spdx.packages.find((p: any) => p.name === 'c');
    expect(c.licenseDeclared).toBe('LicenseRef-SEE-LICENSE-IN-LICENSE.txt');
    expect(spdx.hasExtractedLicensingInfos).toEqual([{ licenseId: 'LicenseRef-SEE-LICENSE-IN-LICENSE.txt', extractedText: 'SEE LICENSE IN LICENSE.txt', name: 'SEE LICENSE IN LICENSE.txt' }]);
    expect(spdx.packages.find((p: any) => p.name === 'b').licenseDeclared).toBe('(MIT OR Apache-2.0)');
    expect(toSpdx({ ...input, components: [comps[0]!] }) as any).not.toHaveProperty('hasExtractedLicensingInfos');
  });
});
