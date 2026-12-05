import { FINDING_STATES, LICENSE_ACTION, licenseAction, type FindingState, type LicenseFinding } from '@ingot-ledger/core';
import { Chevron, Group, Segmented, Status } from './parts';

export interface LicensesScreenProps {
  findings: LicenseFinding[];
  filter: FindingState;
  onFilter: (state: FindingState) => void;
}

const heading = (state: FindingState) => FINDING_STATES.find((s) => s.key === state)?.label ?? state;

/** AI-written code that closely matches open-source code with a restrictive license. */
export function LicensesScreen({ findings, filter, onFilter }: LicensesScreenProps) {
  const shown = findings.filter((f) => f.state === filter);
  return (
    <>
      <header className="lg-head">
        <div>
          <h1>Licenses</h1>
          <p>AI-written code that closely matches open-source code with a restrictive license.</p>
        </div>
        <Segmented label="State" options={FINDING_STATES} value={filter} onChange={onFilter} />
      </header>
      <section className="lg-section">
        <Group title={`${heading(filter)} · sample data`}>
          {shown.length === 0 ? <div className="lg-empty">Nothing here.</div> : null}
          {shown.map((f) => {
            const action = LICENSE_ACTION[licenseAction(f.license)];
            return (
              <a key={f.id} className="lg-row" href={`#/changes/${f.changeId}`}>
                <div className="lg-row__main">
                  <div className="lg-row__title">{f.title}</div>
                  <div className="lg-row__meta">
                    {f.repo} · {f.path}
                    {f.pr !== undefined ? ` · #${f.pr}` : ''}
                  </div>
                </div>
                <div className="lg-row__end">
                  <span className="lg-chip">{f.license}</span>
                  <span className="lg-muted">{f.match}% match</span>
                  {f.state === 'open' ? <Status tone={action.tone} label={action.label} /> : null}
                  <Chevron />
                </div>
              </a>
            );
          })}
        </Group>
        <p className="lg-note">GPL and AGPL block a release. LGPL and MPL need a legal note.</p>
      </section>
    </>
  );
}
