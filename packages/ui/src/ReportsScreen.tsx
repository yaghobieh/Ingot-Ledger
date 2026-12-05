import { flagsNote, flagsText } from './flags';
import { includes, inRange, needsPlan, overviewStats, type LedgerData, type RangeKey } from '@ingot-ledger/core';
import { Logo } from './Logo';
import { ChainWarning, FactRow, Group } from './parts';
import { tNote, tServerMessage, useT } from './i18n';

export type IncludeKey = 'records' | 'licenses' | 'sbom' | 'integrity';
export type Include = Record<IncludeKey, boolean>;
export const DEFAULT_INCLUDE: Include = { records: true, licenses: true, sbom: true, integrity: true };

const OPTIONS: { key: IncludeKey; title: string; sub: string }[] = [
  { key: 'records', title: 'Change records', sub: 'Model, agent, prompt, approvers' },
  { key: 'licenses', title: 'License findings', sub: 'Open, accepted and rewritten' },
  { key: 'sbom', title: 'SBOM', sub: 'CycloneDX · every component' },
  { key: 'integrity', title: 'Proof of integrity', sub: 'Anyone can check nothing changed' },
];

export type ExportKind = 'sbom' | 'report' | 'pdf';

export interface ExportStatus {
  busy: boolean;
  /** What happened last, in plain words. */
  message?: string;
  error?: boolean;
  /** Files were written, so "Show in Finder" has something to show. */
  canReveal?: boolean;
}

export interface ReportsScreenProps {
  data: LedgerData;
  range: RangeKey;
  include: Include;
  onInclude: (key: IncludeKey, on: boolean) => void;
  /** The repository the downloads are for (real data with several repositories). */
  repo?: string;
  onRepo?: (repo: string) => void;
  /** Without it the downloads stay off (the preview and the tests). */
  onExport?: (kind: ExportKind) => void;
  exporting?: ExportStatus;
  /** Show the file just exported in Finder / File Explorer; `platform` is the system (darwin, win32, ...) and words the button. */
  onReveal?: () => void;
  platform?: string;
}

/** A signed record for audits, customers and due diligence: what goes in, and a preview of the first page. */
export function ReportsScreen({ data, range, include, onInclude, repo, onRepo, onExport, exporting, onReveal, platform }: ReportsScreenProps) {
  const t = useT();
  const r = data.report;
  const canExport = Boolean(onExport) && !data.sample && !exporting?.busy && (data.repos?.length ?? 0) > 0;
  const plan = data.entitlements;
  const can = (feature: 'signedReport' | 'pdf' | 'sbom') => canExport && includes(plan, feature);
  const s = overviewStats(inRange(data.changes, range), data.findings);
  // A signed report always holds the records, the license counts and the proof of integrity; only the SBOM is a choice. The switches are real only on the preview.
  const locked = (key: IncludeKey): boolean => !data.sample && key !== 'sbom';
  const on = (key: IncludeKey): boolean => include[key] || locked(key);
  const cells: [string, string, boolean, string?][] = [
    ['AI changes', String(s.changes), on('records')],
    ['Reviewed', `${s.reviewedPct}%`, on('records')],
    ['License flags', flagsText(data, s.openFlags), on('licenses'), flagsNote(t, data)],
    ['Components', r.components === 0 && !data.sample ? '—' : String(r.components), on('sbom')],
  ];
  return (
    <>
      <header className="lg-head">
        <div>
          <h1>{t('Reports')}</h1>
          <p>{t('A signed record for audits, customers and due diligence.')}</p>
        </div>
      </header>
      <div className="lg-report">
        <div className="lg-report__form">
          <Group title={t('Scope')}>
            {data.repos && data.repos.length > 1 && onRepo ? (
              <label className="lg-toggle">
                <span className="lg-row__title">{t('Repository')}</span>
                <select aria-label={t('Repository')} value={repo ?? data.repos[0]} onChange={(e) => onRepo(e.target.value)}>
                  {data.repos.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <FactRow label={t('Repository')} value={r.repo || t('None yet')} />
            )}
            <FactRow label={t('Release')} value={r.release} />
          </Group>
          <Group title={t('Include')}>
            {OPTIONS.map((o) => (
              <label key={o.key} className="lg-toggle">
                <span>
                  <span className="lg-row__title">{t(o.title)}</span>
                  <span className="lg-toggle__sub">{locked(o.key) ? t('Always in a signed report') : t(o.sub)}</span>
                </span>
                <input type="checkbox" checked={on(o.key)} disabled={locked(o.key)} onChange={(e) => onInclude(o.key, e.target.checked)} />
                <span className="lg-switch" aria-hidden="true">
                  <span />
                </span>
              </label>
            ))}
          </Group>
          <div className="lg-actions">
            <button type="button" className="lg-button" disabled={!can('pdf')} onClick={() => onExport?.('pdf')} title={tNote(t, needsPlan(plan, 'pdf')) || (canExport ? t('The PDF and the signed JSON it repeats') : undefined)}>
              {t('Download PDF')}
            </button>
            <button type="button" className="lg-button lg-button--quiet" disabled={!can('signedReport')} onClick={() => onExport?.('report')} title={tNote(t, needsPlan(plan, 'signedReport')) || undefined}>
              {exporting?.busy ? t('Working…') : t('Signed report')}
            </button>
            <button type="button" className="lg-button lg-button--quiet" disabled={!can('sbom')} onClick={() => onExport?.('sbom')} title={tNote(t, needsPlan(plan, 'sbom')) || undefined}>
              {t('SBOM')}
            </button>
          </div>
          <ChainWarning repos={data.brokenRepos} t={t} />
          {data.sample ? <p className="lg-note">{t('Downloads need real records. This is a preview with sample data.')}</p> : null}
          {!data.sample && (data.repos?.length ?? 0) === 0 ? <p className="lg-note">{t('There are no records to export yet. Downloads turn on once a repository has its first record.')}</p> : null}
          {!data.sample && plan && !(plan.signedReport && plan.pdf) ? (
            <p className="lg-note">
              {t(plan.signedReport ? '{plan} includes the SBOM. {note}' : '{plan} includes the SBOM, not signed reports or the PDF. {note}', { plan: plan.label, note: tNote(t, needsPlan(plan, 'signedReport') ?? needsPlan(plan, 'pdf')) })}
            </p>
          ) : null}
          {!data.sample ? (
            <p className="lg-note">
              {r.signedBy === 'your own key'
                ? t('The report is signed with your own key. It shows the file was not changed after it was signed.')
                : t('The Ingot account service signs the report after checking that the record chain is intact. Its public key is published, so anyone can check the report offline.')}
            </p>
          ) : null}
          {exporting?.message ? (
            <p className="lg-note" role={exporting.error ? 'alert' : 'status'}>
              {tServerMessage(t, exporting.message)}
              {exporting.canReveal && onReveal ? (
                <>
                  {' '}
                  <button type="button" className="lg-banner__retry" onClick={onReveal}>
                    {t(platform === 'darwin' ? 'Show in Finder' : platform === 'win32' ? 'Show in File Explorer' : 'Show in folder')}
                  </button>
                </>
              ) : null}
            </p>
          ) : null}
        </div>
        <div className="lg-paper-wrap">
          <div className="lg-paper" dir="ltr" aria-label={t('Report preview')}>
            <div className="lg-paper__brand">
              <Logo />
              <span>Ingot Ledger report</span>
            </div>
            <div className="lg-paper__title">
              {r.repo || t('No repository yet')} · release {r.release}
            </div>
            <div className="lg-paper__sub">
              Period {r.period} · {r.signedBy === 'not signed yet' ? r.signedBy : `signed by ${r.signedBy}`}
            </div>
            <div className="lg-paper__rule" />
            <div className="lg-paper__grid">
              {cells
                .filter(([, , on]) => on)
                .map(([label, value, , note]) => (
                  <div key={label}>
                    {label}
                    <div className="lg-paper__num">{value}</div>
                    {note ? <div className="lg-muted">{note}</div> : null}
                  </div>
                ))}
            </div>
            <div className="lg-paper__rule" />
            {on('integrity') ? <div className="lg-paper__hash">integrity {r.integrity}</div> : null}
          </div>
        </div>
      </div>
    </>
  );
}
