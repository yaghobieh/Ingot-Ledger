import { inRange, overviewStats, type LedgerData, type RangeKey } from '@ingot-ledger/core';
import { Logo } from './Logo';
import { FactRow, Group } from './parts';

export type IncludeKey = 'records' | 'licenses' | 'sbom' | 'integrity';
export type Include = Record<IncludeKey, boolean>;
export const DEFAULT_INCLUDE: Include = { records: true, licenses: true, sbom: true, integrity: true };

const OPTIONS: { key: IncludeKey; title: string; sub: string }[] = [
  { key: 'records', title: 'Change records', sub: 'Model, agent, prompt, approvers' },
  { key: 'licenses', title: 'License findings', sub: 'Open, accepted and rewritten' },
  { key: 'sbom', title: 'SBOM', sub: 'CycloneDX · every component' },
  { key: 'integrity', title: 'Proof of integrity', sub: 'Anyone can check nothing changed' },
];

export interface ReportsScreenProps {
  data: LedgerData;
  range: RangeKey;
  include: Include;
  onInclude: (key: IncludeKey, on: boolean) => void;
}

/** A signed record for audits, customers and due diligence: what goes in, and a preview of the first page. */
export function ReportsScreen({ data, range, include, onInclude }: ReportsScreenProps) {
  const r = data.report;
  const s = overviewStats(inRange(data.changes, range), data.findings);
  const cells: [string, string, boolean][] = [
    ['AI changes', String(s.changes), include.records],
    ['Reviewed', `${s.reviewedPct}%`, include.records],
    ['License flags', String(s.openFlags), include.licenses],
    ['Components', String(r.components), include.sbom],
  ];
  return (
    <>
      <header className="lg-head">
        <div>
          <h1>Reports</h1>
          <p>A signed record for audits, customers and due diligence.</p>
        </div>
      </header>
      <div className="lg-report">
        <div className="lg-report__form">
          <Group title="Scope">
            <FactRow label="Repository" value={r.repo} />
            <FactRow label="Release" value={r.release} />
          </Group>
          <Group title="Include">
            {OPTIONS.map((o) => (
              <label key={o.key} className="lg-toggle">
                <span>
                  <span className="lg-row__title">{o.title}</span>
                  <span className="lg-toggle__sub">{o.sub}</span>
                </span>
                <input type="checkbox" checked={include[o.key]} onChange={(e) => onInclude(o.key, e.target.checked)} />
                <span className="lg-switch" aria-hidden="true">
                  <span />
                </span>
              </label>
            ))}
          </Group>
          <div className="lg-actions">
            <button type="button" className="lg-button" disabled>
              Download PDF
            </button>
            <button type="button" className="lg-button lg-button--quiet" disabled>
              JSON
            </button>
            <button type="button" className="lg-button lg-button--quiet" disabled>
              SBOM
            </button>
          </div>
          {data.sample ? <p className="lg-note">Downloads arrive with the report engine. This is a preview with sample data.</p> : null}
        </div>
        <div className="lg-paper-wrap">
          <div className="lg-paper" aria-label="Report preview">
            <div className="lg-paper__brand">
              <Logo />
              <span>Ingot Ledger report</span>
            </div>
            <div className="lg-paper__title">
              {r.repo} · release {r.release}
            </div>
            <div className="lg-paper__sub">
              Period {r.period} · signed by {r.signedBy}
            </div>
            <div className="lg-paper__rule" />
            <div className="lg-paper__grid">
              {cells
                .filter(([, , on]) => on)
                .map(([label, value]) => (
                  <div key={label}>
                    {label}
                    <div className="lg-paper__num">{value}</div>
                  </div>
                ))}
            </div>
            <div className="lg-paper__rule" />
            {include.integrity ? <div className="lg-paper__hash">integrity {r.integrity}</div> : null}
          </div>
        </div>
      </div>
    </>
  );
}
