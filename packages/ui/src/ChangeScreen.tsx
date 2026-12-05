import { CHANGE_STATUS, type LedgerChange } from '@ingot-ledger/core';
import { FactRow, Group, Status } from './parts';

const sealed = (c: LedgerChange) => (c.status === 'sealed' ? 'Sealed in the record' : CHANGE_STATUS[c.status].label);

/** The record of one AI change: who made it, who approved it, and what happened in order. */
export function ChangeScreen({ change: c }: { change: LedgerChange }) {
  const st = CHANGE_STATUS[c.status];
  const where = [c.repo, c.pr !== undefined ? `pull request #${c.pr}` : undefined, c.prState].filter(Boolean).join(' · ');
  return (
    <>
      <div>
        <a className="lg-back" href="#/overview">
          ‹ Overview
        </a>
      </div>
      <header className="lg-head">
        <div>
          <h1>{c.title}</h1>
          <p>{where}</p>
        </div>
        <Status tone={st.tone} label={sealed(c)} />
      </header>
      <div className="lg-two">
        <Group title="Made by">
          {c.model ? <FactRow label="Model" value={c.model} /> : null}
          <FactRow label="Agent" value={c.agent} />
          {c.askedBy ? <FactRow label="Asked by" value={c.askedBy} /> : null}
          {c.promptHash ? <FactRow label="Prompt" value={c.promptHash} mono /> : null}
          <FactRow label="Files used" value={String(c.filesUsed)} />
        </Group>
        <Group title="Approved by">
          {c.approvals.length === 0 ? <FactRow label="Approval" value="Waiting" /> : null}
          {c.approvals.map((a) => (
            <FactRow key={a.label} label={a.label} value={a.who} />
          ))}
          {c.tests ? <FactRow label="Tests" value={c.tests} /> : null}
          {c.commit ? <FactRow label="Commit" value={c.commit} mono /> : null}
          <FactRow label="License check" value={c.licenseCheck} />
        </Group>
      </div>
      <Group title="Timeline">
        {c.timeline.map((t) => (
          <FactRow key={`${t.at}-${t.text}`} label={t.text} value={t.at} />
        ))}
      </Group>
    </>
  );
}
