import { TIER_LABEL, CHANGE_STATUS, RANGES, changeMeta, inRange, overviewStats, type LedgerData, type RangeKey } from '@ingot-ledger/core';
import { Chevron, Group, Segmented, Status } from './parts';

export interface OverviewScreenProps {
  data: LedgerData;
  range: RangeKey;
  onRange: (range: RangeKey) => void;
}

/** Every AI-made change in the chosen range, who approved it, and what it contains. */
export function OverviewScreen({ data, range, onRange }: OverviewScreenProps) {
  const changes = inRange(data.changes, range);
  const s = overviewStats(changes, data.findings);
  const stats: [string, string][] = [
    ['AI changes', String(s.changes)],
    ['Reviewed by a person', `${s.reviewedPct}%`],
    ['Open license flags', data.licenseChecked === false ? '—' : String(s.openFlags)],
    ['Full record', `${s.fullRecordPct}%`],
  ];
  return (
    <>
      <header className="lg-head">
        <div>
          <h1>Overview</h1>
          <p>Every AI-made change, who approved it, and what it contains.</p>
        </div>
        <div className="lg-head__tools">
          <Segmented label="Range" options={RANGES.map((r) => ({ key: r.key, label: r.label }))} value={range} onChange={onRange} />
          <a className="lg-link-button" href="#/reports">
            Export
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
      {data.sample && data.entitlements && !data.entitlements.record ? (
        <p className="lg-note">
          Your plan ({data.entitlements.label}) shows a preview with sample data. Recording your AI changes is included from {TIER_LABEL.lite}.
        </p>
      ) : null}
      {data.unmarkedReviews ? (
        <p className="lg-note">
          {data.unmarkedReviews} reviewed {data.unmarkedReviews === 1 ? 'change has' : 'changes have'} no Ingot agent marker and {data.unmarkedReviews === 1 ? 'is' : 'are'} not counted as AI-made. {data.unmarkedReviews === 1 ? 'It stays' : 'They stay'} in the signed record.
        </p>
      ) : null}
      <Group title={data.sample ? 'Recent changes · sample data' : 'Recent changes'}>
        {changes.length === 0 ? (
          <div className="lg-empty" role="status">
            {!data.sample && (data.repos?.length ?? 0) === 0
              ? 'Nothing is recorded yet. AI-made changes appear here once Ingot Review, Zaprex or the review tray in the IDE records them.'
              : 'No AI changes in this range.'}
          </div>
        ) : null}
        {changes.map((c) => {
          const st = CHANGE_STATUS[c.status];
          return (
            <a key={c.id} className="lg-row" href={`#/changes/${c.id}`}>
              <div className="lg-row__main">
                <div className="lg-row__title">{c.title}</div>
                <div className="lg-row__meta">{changeMeta(c)}</div>
              </div>
              <div className="lg-row__end">
                <Status tone={st.tone} label={st.label} />
                <Chevron />
              </div>
            </a>
          );
        })}
      </Group>
    </>
  );
}
