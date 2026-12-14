import { useId, useState } from 'react';
import { Link } from 'react-router';
import type { Asset, HistoryRange } from '@server/types';
import { describeApiError } from '../api';
import { useAssetHistory } from '../hooks/useAsset';
import { GapChart } from './GapChart';
import { Segmented } from './Segmented';
import styles from './HistoryCard.module.css';

const RANGE_OPTIONS = [
  { value: '24h', label: '24h' },
  { value: '7d', label: '7d' },
] as const satisfies readonly { value: HistoryRange; label: string }[];

export function HistoryCard({ asset, alsoOn }: { asset: Asset; alsoOn: Asset[] }) {
  const titleId = useId();
  const [range, setRange] = useState<HistoryRange>('24h');
  const { data, error, isPending, refetch } = useAssetHistory(asset.mint, range, asset.isPrimary);

  let body;
  if (!asset.isPrimary) {
    const primary = alsoOn.find((a) => a.isPrimary);
    body = (
      <div className={styles.message}>
        <p>History is tracked for the primary issuer{primary ? ` (${primary.issuer})` : ''} only.</p>
        {primary && <Link className="btn btn-secondary" to={`/assets/${primary.mint}`}>View {primary.issuer} history</Link>}
      </div>
    );
  } else if (data) {
    if (data.points.length === 0) body = <p className={styles.message}>No history yet.</p>;
    else if (data.points.every((p) => p.gapBps === null)) body = <p className={styles.message}>No gap history: no reference price in this period.</p>;
    else body = <GapChart points={data.points} range={range} />;
  } else if (isPending) {
    body = (
      <div className={styles.skeleton} aria-hidden="true">
        <span className="sk-block" style={{ height: 240 }} />
      </div>
    );
  } else if (error) {
    body = (
      <div className={styles.message} role="alert">
        <p>{describeApiError(error)}</p>
        <button className="btn btn-secondary" type="button" onClick={() => void refetch()}>Try again</button>
      </div>
    );
  }

  return (
    <section className="card" aria-labelledby={titleId}>
      <div className="card-head">
        <div>
          <h2 id={titleId}>Gap over the last {range === '24h' ? '24 hours' : '7 days'}</h2>
          {asset.isPrimary && <p>5-min snapshots · bps · times in your time zone</p>}
        </div>
        {asset.isPrimary && <Segmented label="History range" options={RANGE_OPTIONS} value={range} onChange={setRange} />}
      </div>
      {body}
    </section>
  );
}
