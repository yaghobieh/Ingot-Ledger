import { useState } from 'react';
import { searchChanges, type LedgerData } from '@ingot-ledger/core';
import { ChainWarning, Group, PagedChanges } from './parts';
import { useT } from './i18n';

/** Every change of the record, newest first, whatever its age (the overview shows a range). */
export function ChangesScreen({ data }: { data: LedgerData }) {
  const t = useT();
  const [query, setQuery] = useState('');
  const found = searchChanges(data.changes, query);
  return (
    <>
      <header className="lg-head">
        <div>
          <h1>{t('Changes')}</h1>
          <p>{t('Every AI-made change in your record, newest first.')}</p>
        </div>
      </header>
      <ChainWarning repos={data.brokenRepos} t={t} />
      {data.changes.length > 0 ? (
        <input type="search" className="lg-search" aria-label={t('Search changes')} placeholder={t('Search changes')} value={query} onChange={(e) => setQuery(e.target.value)} />
      ) : null}
      <Group title={data.sample ? t('All changes · sample data') : t('All changes')}>
        {data.changes.length === 0 ? (
          <div className="lg-empty" role="status">
            {t('No changes yet')}. {t('AI-made changes show up here once they are recorded.')}
          </div>
        ) : null}
        {data.changes.length > 0 && found.length === 0 ? (
          <div className="lg-empty" role="status">
            {t('No changes match "{query}".', { query: query.trim() })}
          </div>
        ) : null}
        <PagedChanges key={query} changes={found} t={t} />
      </Group>
    </>
  );
}
