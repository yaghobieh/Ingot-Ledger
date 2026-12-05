import type { LedgerData } from '@ingot-ledger/core';
import { ChainWarning, ChangeRow, Group } from './parts';
import { useT } from './i18n';

/** Every change of the record, newest first, whatever its age (the overview shows a range). */
export function ChangesScreen({ data }: { data: LedgerData }) {
  const t = useT();
  return (
    <>
      <header className="lg-head">
        <div>
          <h1>{t('Changes')}</h1>
          <p>{t('Every AI-made change in your record, newest first.')}</p>
        </div>
      </header>
      <ChainWarning repos={data.brokenRepos} t={t} />
      <Group title={data.sample ? t('All changes · sample data') : t('All changes')}>
        {data.changes.length === 0 ? (
          <div className="lg-empty" role="status">
            {t('No changes yet')}. {t('AI-made changes show up here once they are recorded.')}
          </div>
        ) : null}
        {data.changes.map((c) => (
          <ChangeRow key={c.id} change={c} t={t} />
        ))}
      </Group>
    </>
  );
}
