import { useState } from 'react';
import type { FindingState, LicenseFinding } from '@ingot-ledger/core';
import { formatWhen, tServerMessage, useLocale, useT } from './i18n';

/** What a decision came back with: done, or why not (an English sentence of the message table). */
export type FindingOutcome = { ok: true } | { ok: false; message: string };
export type FindingDecider = (finding: LicenseFinding, state: FindingState, note: string) => Promise<FindingOutcome>;

const NOTE_MAX = 500;

/** Who decided, when and why, as one line. Shown to everyone who can see the finding. */
export function DecisionLine({ finding: f }: { finding: LicenseFinding }) {
  const t = useT();
  const locale = useLocale();
  if (!f.decidedBy || f.state === 'open') return null;
  const when = f.decidedAt ? formatWhen(locale, f.decidedAt) : '—';
  return (
    <div className="lg-row__meta">
      {f.state === 'accepted' ? t('Accepted by {who} on {when}', { who: f.decidedBy, when }) : t('Marked rewritten by {who} on {when}', { who: f.decidedBy, when })}
      {f.note ? ` · ${f.note}` : ''}
    </div>
  );
}

/**
 * Accept, mark rewritten or reopen one finding. Accepting asks for a note (it stays on record with who and when); a rewrite may have one.
 * What the server refuses (plan, the team role) is said in the person's language, never swallowed.
 */
export function FindingActions({ finding: f, onDecide }: { finding: LicenseFinding; onDecide: FindingDecider }) {
  const t = useT();
  const [mode, setMode] = useState<'accepted' | 'rewritten' | undefined>();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const run = async (state: FindingState, text: string) => {
    setBusy(true);
    setError(undefined);
    const r = await onDecide(f, state, text.trim()).catch((): { ok: false; message: string } => ({ ok: false, message: 'The change was not saved. Try again.' }));
    setBusy(false);
    if (r.ok) {
      setMode(undefined);
      setNote('');
    } else setError(r.message);
  };
  const needsNote = mode === 'accepted';
  return (
    <div className="lg-finding-actions">
      <div className="lg-actions">
        {f.state !== 'open' ? (
          <button type="button" className="lg-button lg-button--quiet" disabled={busy} onClick={() => void run('open', '')}>
            {t('Reopen')}
          </button>
        ) : null}
        {f.state !== 'accepted' ? (
          <button type="button" className="lg-button lg-button--quiet" disabled={busy} onClick={() => setMode('accepted')}>
            {t('Accept…')}
          </button>
        ) : null}
        {f.state !== 'rewritten' ? (
          <button type="button" className="lg-button lg-button--quiet" disabled={busy} onClick={() => setMode('rewritten')}>
            {t('Mark rewritten…')}
          </button>
        ) : null}
      </div>
      {mode ? (
        <form
          className="lg-finding-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!needsNote || note.trim() !== '') void run(mode, note);
          }}
        >
          <label>
            <span className="lg-toggle__sub">{needsNote ? t('Why is it accepted? A note is required.') : t('What was rewritten? (optional)')}</span>
            <textarea className="lg-input" value={note} maxLength={NOTE_MAX} rows={2} autoFocus required={needsNote} aria-label={t('Note')} onChange={(e) => setNote(e.target.value)} />
          </label>
          <div className="lg-actions">
            <button type="submit" className="lg-button" disabled={busy || (needsNote && note.trim() === '')}>
              {busy ? t('Working…') : t('Save')}
            </button>
            <button type="button" className="lg-button lg-button--quiet" disabled={busy} onClick={() => { setMode(undefined); setNote(''); setError(undefined); }}>
              {t('Cancel')}
            </button>
          </div>
        </form>
      ) : null}
      {error ? (
        <p className="lg-note" role="alert">
          {tServerMessage(t, error)}
        </p>
      ) : null}
    </div>
  );
}
