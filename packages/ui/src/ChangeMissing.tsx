import { useT } from './i18n';

/** `#/changes` with nothing recorded yet, or a change id the record does not have (an old link, or another account's change). */
export function ChangeMissing({ empty }: { empty: boolean }) {
  const t = useT();
  return (
    <>
      <div>
        <a className="lg-back" href="#/overview">
          <span className="lg-back__arrow" aria-hidden="true">‹</span> {t('Overview')}
        </a>
      </div>
      <header className="lg-head">
        <div>
          <h1>{empty ? t('No changes yet') : t('Change not found')}</h1>
          <p>{empty ? t('AI-made changes show up here once they are recorded.') : t('This change is not in your record. It may be outside the repositories you can see.')}</p>
        </div>
      </header>
    </>
  );
}
