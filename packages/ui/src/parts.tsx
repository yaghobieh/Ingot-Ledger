import { useState, type ReactNode } from 'react';
import { CHANGE_STATUS, type LedgerChange, type Tone } from '@ingot-ledger/core';
import { tChangeTitle, type T } from './i18n';

export function StatusDot({ tone }: { tone: Tone }) {
  return <span className={`lg-dot lg-dot--${tone}`} aria-hidden="true" />;
}

export function Status({ tone, label }: { tone: Tone; label: string }) {
  return (
    <span className="lg-status">
      <StatusDot tone={tone} />
      {label}
    </span>
  );
}

/** The iOS-style segmented control: one choice of a few. */
export function Segmented<K extends string>({ label, options, value, onChange }: { label: string; options: { key: K; label: string }[]; value: K; onChange: (key: K) => void }) {
  return (
    <div className="lg-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.key} type="button" aria-pressed={o.key === value} onClick={() => onChange(o.key)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A titled grouped list: small grey heading over a rounded box of rows. */
export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="lg-section">
      <h2>{title}</h2>
      <div className="lg-group">{children}</div>
    </section>
  );
}

/** A label and a value, for the facts of one change. */
export function FactRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="lg-row">
      <span className="lg-row__key">{label}</span>
      <span className={`lg-row__val${mono ? ' lg-row__val--mono' : ''}`}>{value}</span>
    </div>
  );
}

/** The grey line under a change: "acme/shop · #412 · Blaze · Review tray". */
export const metaOf = (t: T, c: Pick<LedgerChange, 'repo' | 'pr' | 'model' | 'source'>): string => [c.repo, c.pr !== undefined ? `#${c.pr}` : undefined, c.model, c.source ? t(c.source) : undefined].filter(Boolean).join(' · ');

/** The repositories whose record chain is broken: a plain, loud sentence, because a report must not be signed for them. */
export function ChainWarning({ repos, t }: { repos: readonly string[] | undefined; t: T }) {
  if (!repos?.length) return null;
  return (
    <p className="lg-note lg-note--alert" role="alert">
      {t('The record chain is broken in {repos}. A report cannot be signed for a broken chain.', { repos: repos.join(', ') })}
    </p>
  );
}

/** One change in a list: its title, the grey line, its state, and a link to its record. */
export function ChangeRow({ change: c, t }: { change: LedgerChange; t: T }) {
  const st = CHANGE_STATUS[c.status];
  return (
    <a className="lg-row" href={`#/changes/${c.id}`}>
      <div className="lg-row__main">
        <div className="lg-row__title">{tChangeTitle(t, c.title)}</div>
        <div className="lg-row__meta">{metaOf(t, c)}</div>
      </div>
      <div className="lg-row__end">
        <Status tone={st.tone} label={t(st.label)} />
        <Chevron />
      </div>
    </a>
  );
}

/** How many changes a list draws at first, and how many more each press of "Show more" adds: a record can hold tens of thousands. */
export const PAGE_SIZE = 50;

/** The rows of a list of changes, a page at a time. Give it a `key` that changes with the filter so it starts from the first page again. */
export function PagedChanges({ changes, t }: { changes: readonly LedgerChange[]; t: T }) {
  const [shown, setShown] = useState(PAGE_SIZE);
  const rows = changes.slice(0, shown);
  const more = changes.length - rows.length;
  return (
    <>
      {rows.map((c) => (
        <ChangeRow key={c.id} change={c} t={t} />
      ))}
      {more > 0 ? (
        <div className="lg-more">
          <span role="status">{t('Showing {shown} of {total}', { shown: rows.length, total: changes.length })}</span>
          <button type="button" className="lg-banner__retry" onClick={() => setShown(shown + PAGE_SIZE)}>
            {t('Show more')}
          </button>
        </div>
      ) : null}
    </>
  );
}

export const Chevron = () => (
  <span className="lg-row__chev" aria-hidden="true">
    ›
  </span>
);
