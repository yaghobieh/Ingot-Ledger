import { FINDING_STATES, LICENSE_ACTION, licenseAction, type FindingState, type LicenseFinding } from '@ingot-ledger/core';
import { DecisionLine } from './FindingActions';
import { Chevron, Group, Segmented, Status } from './parts';
import { tChangeTitle, tNote, tServerMessage, useT } from './i18n';

export interface LicensesScreenProps {
  findings: LicenseFinding[];
  filter: FindingState;
  onFilter: (state: FindingState) => void;
  /** The findings are the account's, not the sample. */
  real?: boolean;
  /** False when no license check ran: an empty list then means nothing was checked, not that nothing was found. */
  checked?: boolean;
  /** How many changes have a license check (real data). Shown when only some do. */
  coverage?: { checked: number; total: number };
  /** Set when the plan does not include the license check ("Included from Gold."): said instead of an empty list. */
  notIncluded?: string;
}

const heading = (state: FindingState) => FINDING_STATES.find((s) => s.key === state)?.label ?? state;

/** Files of AI-made changes that carry a restrictive license. */
export function LicensesScreen({ findings, filter, onFilter, real = false, checked = true, coverage, notIncluded }: LicensesScreenProps) {
  const t = useT();
  const shown = findings.filter((f) => f.state === filter);
  return (
    <>
      <header className="lg-head">
        <div>
          <h1>{t('Licenses')}</h1>
          <p>{t('Files of AI-made changes that carry a restrictive license.')}</p>
        </div>
        <Segmented label={t('State')} options={FINDING_STATES.map((s) => ({ key: s.key, label: t(s.label) }))} value={filter} onChange={onFilter} />
      </header>
      <section className="lg-section">
        <Group title={real ? t(heading(filter)) : t('{state} · sample data', { state: t(heading(filter)) })}>
          {shown.length === 0 ? <div className="lg-empty">{notIncluded ? t('The license check is not in your plan. {note}', { note: tNote(t, notIncluded) }) : checked ? t('Nothing here.') : t('No change has a license check yet. Ingot Review runs it on the pull requests it reviews.')}</div> : null}
          {shown.map((f) => {
            const action = LICENSE_ACTION[licenseAction(f.license)];
            return (
              <a key={f.id} className="lg-row" href={`#/changes/${f.changeId}`}>
                <div className="lg-row__main">
                  <div className="lg-row__title">{tChangeTitle(t, f.title)}</div>
                  <div className="lg-row__meta">
                    {f.repo} · {f.path}
                    {f.pr !== undefined ? ` · #${f.pr}` : ''}
                  </div>
                  <DecisionLine finding={f} />
                </div>
                <div className="lg-row__end">
                  <span className="lg-chip">{f.license}</span>
                  <span className="lg-muted">{f.source ? tServerMessage(t, f.source) : t('{n}% match', { n: f.match })}</span>
                  {f.state === 'open' ? <Status tone={action.tone} label={t(action.label)} /> : null}
                  <Chevron />
                </div>
              </a>
            );
          })}
        </Group>
        {coverage && coverage.checked > 0 && coverage.checked < coverage.total ? <p className="lg-note">{t('{checked} of {total} changes have a license check.', { checked: coverage.checked, total: coverage.total })}</p> : null}
        <p className="lg-note">{t('GPL and AGPL block a release. LGPL and MPL need a legal note.')}</p>
      </section>
    </>
  );
}
