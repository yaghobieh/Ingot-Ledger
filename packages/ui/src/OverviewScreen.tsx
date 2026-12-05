import { flagsNote, flagsText } from './flags';
import { TIER_LABEL, RANGES, inRange, overviewStats, type LedgerData, type RangeKey } from '@ingot-ledger/core';
import { ChainWarning, Group, PagedChanges, Segmented } from './parts';
import { useT } from './i18n';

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
  const stats: [string, string, string?][] = [
    [t('AI changes'), String(s.changes)],
    [t('Reviewed by a person'), `${s.reviewedPct}%`],
    [t('Open license flags'), flagsText(data, s.openFlags), flagsNote(t, data)],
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
        {stats.map(([label, value, note]) => (
          <div className="lg-stat" key={label}>
            <div className="lg-stat__label">{label}</div>
            <div className="lg-stat__value">{value}</div>
            {note ? <div className="lg-stat__note">{note}</div> : null}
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
        <PagedChanges key={range} changes={changes} t={t} />
      </Group>
    </>
  );
}
