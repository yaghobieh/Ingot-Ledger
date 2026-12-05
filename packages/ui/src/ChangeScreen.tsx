import { CHANGE_STATUS, type LedgerChange } from '@ingot-ledger/core';
import { FactRow, Group, Status } from './parts';
import { formatWhen, tChangeTitle, tTimeline, useLocale, useT, type T } from './i18n';

const sealed = (t: T, c: LedgerChange) => t(c.status === 'sealed' ? 'Sealed in the record' : CHANGE_STATUS[c.status].label);

/** The record of one AI change: who made it, who approved it, and what happened in order. */
export function ChangeScreen({ change: c }: { change: LedgerChange }) {
  const t = useT();
  const locale = useLocale();
  const st = CHANGE_STATUS[c.status];
  const where = [c.repo, c.pr !== undefined ? t('pull request #{n}', { n: c.pr }) : undefined, c.prState].filter(Boolean).join(' · ');
  return (
    <>
      <div>
        <a className="lg-back" href="#/overview">
          <span className="lg-back__arrow" aria-hidden="true">‹</span> {t('Overview')}
        </a>
      </div>
      <header className="lg-head">
        <div>
          <h1>{tChangeTitle(t, c.title)}</h1>
          <p>{where}</p>
        </div>
        <Status tone={st.tone} label={sealed(t, c)} />
      </header>
      <div className="lg-two">
        <Group title={t('Made by')}>
          {c.model ? <FactRow label={t('Model')} value={c.model} /> : null}
          <FactRow label={t('Agent')} value={t(c.agent)} />
          {c.askedBy ? <FactRow label={t('Asked by')} value={c.askedBy} /> : null}
          {c.promptHash ? <FactRow label={t('Prompt')} value={c.promptHash} mono /> : null}
          <FactRow label={t('Files used')} value={String(c.filesUsed)} />
        </Group>
        <Group title={t('Approved by')}>
          {c.approvals.length === 0 ? <FactRow label={t('Approval')} value={t('Waiting')} /> : null}
          {c.approvals.map((a) => (
            <FactRow key={a.label} label={t(a.label)} value={a.who} />
          ))}
          {c.tests ? <FactRow label={t('Tests')} value={c.tests} /> : null}
          {c.commit ? <FactRow label={t('Commit')} value={c.commit} mono /> : null}
          <FactRow label={t('License check')} value={t(c.licenseCheck)} />
        </Group>
      </div>
      <Group title={t('Timeline')}>
        {c.timeline.map((entry) => (
          <FactRow key={`${entry.at}-${entry.text}`} label={tTimeline(t, entry.text)} value={entry.iso ? formatWhen(locale, entry.iso) : entry.at} />
        ))}
      </Group>
    </>
  );
}
