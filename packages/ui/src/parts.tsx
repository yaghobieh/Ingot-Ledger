import type { ReactNode } from 'react';
import type { LedgerChange, Tone } from '@ingot-ledger/core';
import type { T } from './i18n';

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

export const Chevron = () => (
  <span className="lg-row__chev" aria-hidden="true">
    ›
  </span>
);
