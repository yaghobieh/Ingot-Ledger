import { TIER_LABEL, CHANGE_STATUS, RANGES, inRange, overviewStats, type LedgerData, type RangeKey } from '@ingot-ledger/core';
import { ChainWarning, Chevron, Group, Segmented, Status, metaOf } from './parts';
import { tChangeTitle, useT } from './i18n';

export interface OverviewScreenProps {
  data: LedgerData;
  range: RangeKey;
  onRange: (range: RangeKey) => void;
}

/** Every AI-made change in the chosen range, who approved it, and what it contains. */
export function OverviewScreen({ data, range, onRange }: OverviewScreenProps) {
  const t = useT();
  const changes = inRange(data.changes, range);
  const s = overviewStats(changes, data.findings);
  const stats: [string, string][] = [
    [t('AI changes'), String(s.changes)],
    [t('Reviewed by a person'), `${s.reviewedPct}%`],
    [t('Open license flags'), data.licenseChecked === false ? '—' : String(s.openFlags)],
    [t('Full record'), `${s.fullRecordPct}%`],
  ];
  return (
    <>
      <header className="lg-head">
        <div>
          <h1>{t('Overview')}</h1>
          <p>{t('Every AI-made change, who approved it, and what it contains.')}</p>
        </div>
        <div className="lg-head__tools">
          <Segmented label={t('Range')} options={RANGES.map((r) => ({ key: r.key, label: t(r.label) }))} value={range} onChange={onRange} />
          <a className="lg-link-button" href="#/reports">
            {t('Export')}
          </a>
        </div>
      </header>
      <div className="lg-stats">
        {stats.map(([label, value]) => (
          <div className="lg-stat" key={label}>
            <div className="lg-stat__label">{label}</div>
            <div className="lg-stat__value">{value}</div>
          </div>
        ))}
      </div>
      <ChainWarning repos={data.brokenRepos} t={t} />
      {data.sample && data.entitlements && !data.entitlements.record ? (
        <p className="lg-note">
          {t('Your plan ({plan}) shows a preview with sample data. Recording your AI changes is included from {tier}.', { plan: data.entitlements.label, tier: TIER_LABEL.lite })}
        </p>
      ) : null}
      {data.unmarkedReviews ? (
        <p className="lg-note">
          {t(data.unmarkedReviews === 1 ? '{n} reviewed change has no Ingot agent marker and is not counted as AI-made. It stays in the signed record.' : '{n} reviewed changes have no Ingot agent marker and are not counted as AI-made. They stay in the signed record.', { n: data.unmarkedReviews })}
        </p>
      ) : null}
      <Group title={data.sample ? t('Recent changes · sample data') : t('Recent changes')}>
        {changes.length === 0 ? (
          <div className="lg-empty" role="status">
            {!data.sample && (data.repos?.length ?? 0) === 0
              ? t('Nothing is recorded yet. AI-made changes appear here once Ingot Review, Zaprex or the review tray in the IDE records them.')
              : t('No AI changes in this range.')}
          </div>
        ) : null}
        {changes.map((c) => {
          const st = CHANGE_STATUS[c.status];
          return (
            <a key={c.id} className="lg-row" href={`#/changes/${c.id}`}>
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
        })}
      </Group>
    </>
  );
}
