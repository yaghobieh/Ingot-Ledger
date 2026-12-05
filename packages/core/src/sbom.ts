import { licenseText, normalizeLicense } from './license.js';

/** SBOM export of Ledger (IDEA-1421): CycloneDX 1.5 and SPDX 2.3, both JSON. Pure and deterministic: the caller passes the time and the id. */

export interface SbomComponent {
  name: string;
  version: string;
  /** Package URL, e.g. "pkg:npm/lodash@4.17.21". Built from `ecosystem` when absent. */
  purl?: string;
  ecosystem?: string;
  /** SPDX id or a common spelling; empty or missing means unknown. */
  license?: string;
  /** SHA-256 of the package file, when known. */
  sha256?: string;
  /** The AI-made change that added it, linking the SBOM to the ledger record. */
  changeId?: string;
}

export interface SbomInput {
  /** "acme/shop" */
  repo: string;
  release: string;
  /** ISO time, passed in so the output is reproducible. */
  createdAt: string;
  /** Stable id of the document, e.g. a UUID. */
  id: string;
  tool?: { name: string; version: string };
  components: readonly SbomComponent[];
}

const TOOL = { name: 'Ingot Ledger', version: '1.0.0' };
const NO_LICENSE = 'NOASSERTION';

export const purlOf = (c: SbomComponent): string => c.purl ?? `pkg:${c.ecosystem ?? 'generic'}/${encodeURIComponent(c.name).replace(/%40/g, '%40').replace(/%2F/g, '/')}@${encodeURIComponent(c.version)}`;

const licenseOf = (c: SbomComponent): string => {
  const l = c.license?.trim();
  return l ? normalizeLicense(l) : NO_LICENSE;
};

/** Same components in the same order, whatever the caller's order, so two exports of one state are byte-identical. */
const sorted = (cs: readonly SbomComponent[]): SbomComponent[] => [...cs].sort((a, b) => purlOf(a).localeCompare(purlOf(b)) || JSON.stringify(a).localeCompare(JSON.stringify(b)));

/** Components with the same package URL are one component. Their fields are merged: the first value of each field, in sorted order, wins. */
const unique = (cs: readonly SbomComponent[]): SbomComponent[] => {
  const byPurl = new Map<string, SbomComponent>();
  for (const c of sorted(cs)) {
    const k = purlOf(c);
    const prev = byPurl.get(k);
    byPurl.set(k, prev ? { ...c, ...Object.fromEntries(Object.entries(prev).filter(([, v]) => v !== undefined && v !== '')) } as SbomComponent : c);
  }
  return [...byPurl.values()];
};

export function toCycloneDx(input: SbomInput): Record<string, unknown> {
  const tool = input.tool ?? TOOL;
  return {
    bomFormat: 'CycloneDX',
    specVersion: '1.5',
    serialNumber: `urn:uuid:${input.id}`,
    version: 1,
    metadata: {
      timestamp: input.createdAt,
      tools: { components: [{ type: 'application', name: tool.name, version: tool.version }] },
      component: { type: 'application', 'bom-ref': input.repo, name: input.repo, version: input.release },
    },
    components: unique(input.components).map((c) => {
      const lic = licenseOf(c);
      const text = lic === NO_LICENSE ? undefined : licenseText(lic);
      return {
        type: 'library',
        'bom-ref': purlOf(c),
        name: c.name,
        version: c.version,
        purl: purlOf(c),
        // The schema allows a SPDX id, an expression, or a free-text name. Free text must not be passed off as an id.
        ...(!text ? {} : text.kind === 'id' ? { licenses: [{ license: { id: text.value } }] } : text.kind === 'expression' ? { licenses: [{ expression: text.value }] } : { licenses: [{ license: { name: text.value } }] }),
        ...(c.sha256 ? { hashes: [{ alg: 'SHA-256', content: c.sha256 }] } : {}),
        ...(c.changeId ? { properties: [{ name: 'ingot-ledger:change', value: c.changeId }] } : {}),
      };
    }),
  };
}

const spdxId = (purl: string): string => `SPDXRef-${purl.replace(/[^A-Za-z0-9.-]/g, '-')}`;

export function toSpdx(input: SbomInput): Record<string, unknown> {
  const tool = input.tool ?? TOOL;
  const comps = unique(input.components);
  const rootId = 'SPDXRef-Repo';
  // A license that is not an SPDX id becomes a LicenseRef with its text, as SPDX requires.
  const extracted = new Map<string, string>();
  const spdxLicense = (c: SbomComponent): string => {
    const lic = licenseOf(c);
    if (lic === NO_LICENSE) return NO_LICENSE;
    const t = licenseText(lic);
    if (t.kind !== 'other') return t.value;
    const ref = `LicenseRef-${t.value.replace(/[^A-Za-z0-9.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'unnamed'}`;
    extracted.set(ref, t.value);
    return ref;
  };
  const licenses = new Map(comps.map((c) => [purlOf(c), spdxLicense(c)]));
  return {
    spdxVersion: 'SPDX-2.3',
    dataLicense: 'CC0-1.0',
    SPDXID: 'SPDXRef-DOCUMENT',
    name: `${input.repo}@${input.release}`,
    documentNamespace: `https://ingotide.com/ledger/sbom/${input.id}`,
    creationInfo: { created: input.createdAt, creators: [`Tool: ${tool.name}-${tool.version}`] },
    documentDescribes: [rootId],
    packages: [
      { SPDXID: rootId, name: input.repo, versionInfo: input.release, downloadLocation: 'NOASSERTION', filesAnalyzed: false, licenseConcluded: 'NOASSERTION', licenseDeclared: 'NOASSERTION', copyrightText: 'NOASSERTION' },
      ...comps.map((c) => ({
        SPDXID: spdxId(purlOf(c)),
        name: c.name,
        versionInfo: c.version,
        downloadLocation: 'NOASSERTION',
        filesAnalyzed: false,
        licenseConcluded: licenses.get(purlOf(c)) ?? NO_LICENSE,
        licenseDeclared: licenses.get(purlOf(c)) ?? NO_LICENSE,
        copyrightText: 'NOASSERTION',
        externalRefs: [{ referenceCategory: 'PACKAGE-MANAGER', referenceType: 'purl', referenceLocator: purlOf(c) }],
        ...(c.sha256 ? { checksums: [{ algorithm: 'SHA256', checksumValue: c.sha256 }] } : {}),
        ...(c.changeId ? { comment: `Added by AI-made change ${c.changeId}` } : {}),
      })),
    ],
    ...(extracted.size ? { hasExtractedLicensingInfos: [...extracted].sort(([a], [b]) => a.localeCompare(b)).map(([licenseId, extractedText]) => ({ licenseId, extractedText, name: extractedText })) } : {}),
    relationships: comps.map((c) => ({ spdxElementId: rootId, relationshipType: 'DEPENDS_ON', relatedSpdxElement: spdxId(purlOf(c)) })),
  };
}

export type SbomFormat = 'cyclonedx' | 'spdx';
export const SBOM_FORMATS: { key: SbomFormat; label: string; file: string }[] = [
  { key: 'cyclonedx', label: 'CycloneDX 1.5 (JSON)', file: 'sbom.cdx.json' },
  { key: 'spdx', label: 'SPDX 2.3 (JSON)', file: 'sbom.spdx.json' },
];

/** The export as text, ending with a newline. */
export const exportSbom = (format: SbomFormat, input: SbomInput): string => `${JSON.stringify(format === 'spdx' ? toSpdx(input) : toCycloneDx(input), null, 2)}\n`;

/** Components that have no license: the number a buyer's legal team asks for first. */
export const unlicensed = (cs: readonly SbomComponent[]): number => unique(cs).filter((c) => licenseOf(c) === NO_LICENSE).length;
