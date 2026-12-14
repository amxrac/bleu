import type { CSSProperties, MouseEvent, ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import type { Asset, ScreenerRow, Snapshot, UntradableReason } from '@server/types';
import { STALE_AFTER_SEC, formatAge, formatBps, formatLocalTime, formatUsd, formatBpsAsPercent } from '../format';
import styles from './ScreenerTableRow.module.css';

const UNTRADABLE_COPY: Record<UntradableReason, string> = {
  decimals_unknown: 'Token decimals unknown',
  no_price: 'No price',
  no_route: 'No route',
};

function toneOf(n: number): string {
  if (n > 0) return styles.pos;
  if (n < 0) return styles.neg;
  return styles.flat;
}

function gapLabel(gapBps: number, gapKind: Snapshot['gapKind']): string {
  switch (gapKind) {
    case 'premium':
      if (gapBps > 0) return 'Premium';
      if (gapBps < 0) return 'Discount';
      return 'At par';
    case 'vs_extended':
      return 'vs overnight/extended price (thin)';
    case 'vs_last_close':
      return 'vs last close';
    case null:
      return 'No reference';
  }
}

function TwoLine({ main, sub, mainClass, subTitle }: { main: ReactNode; sub: ReactNode; mainClass: string; subTitle?: string }) {
  return (
    <div className={styles.cell2}>
      <span className={mainClass}>{main}</span>
      <span className={styles.sub} title={subTitle}>{sub}</span>
    </div>
  );
}

const Bps = ({ bps }: { bps: number }) => (
  <span title={formatBpsAsPercent(bps)}>
    {formatBps(bps)} <span className="unit">bps</span>
  </span>
);

function ExitCell({ asset, snapshot }: { asset: Asset; snapshot: Snapshot }) {
  const flat = `${styles.bps} ${styles.flat}`;
  if (!asset.tradable) {
    return <TwoLine main="—" sub={asset.untradableReason ? UNTRADABLE_COPY[asset.untradableReason] : 'No quote'} mainClass={`${flat} mono`} />;
  }
  const { gapBps, exitBps, exitFailure } = snapshot;
  if (exitFailure === 'no_route') return <span className={flat}>No route</span>;
  if (exitFailure === 'request_failed') return <span className={flat}>Unavailable</span>;
  if (exitBps === null || gapBps === null || gapBps === 0) return <span className={`${flat} mono`}>—</span>;

  const rounded = Math.round(exitBps);
  if (rounded === 0) return <TwoLine main="Gap gone" sub="costs about equal the gap" mainClass={flat} />;
  if (Math.sign(rounded) !== Math.sign(gapBps)) {
    return <TwoLine main="Gap gone" sub={`costs exceed by ${Math.abs(rounded)} bps`} mainClass={flat} />;
  }

  const kept = Math.min(100, Math.max(0, Math.round((exitBps / gapBps) * 100)));
  return (
    <div className={styles.cell2}>
      <span className={styles.exitWrap}>
        <span className={styles.meter} role="img" aria-label={`${kept}% of the gap kept`}>
          <i style={{ '--kept': `${kept}%` } as CSSProperties} />
        </span>
        <span className={`${styles.bps} mono ${toneOf(exitBps)}`}><Bps bps={exitBps} /></span>
      </span>
      <span className={styles.sub}>{kept}% kept</span>
    </div>
  );
}

function SnapshotCells({ asset, snapshot, nowSec }: { asset: Asset; snapshot: Snapshot; nowSec: number }) {
  const age = nowSec - snapshot.ts;
  const price = `${styles.price} mono`;

  const cached = snapshot.referenceSource === 'cache';
  let referenceSub: ReactNode = 'No reference';
  let referenceTitle: string | undefined;
  if (snapshot.referencePrice !== null && snapshot.referenceAsOf !== null) {
    referenceSub = formatAge(nowSec - snapshot.referenceAsOf);
    referenceTitle = formatLocalTime(snapshot.referenceAsOf);
  } else if (snapshot.referencePrice !== null) {
    referenceSub = '';
  }
  if (cached) {
    referenceTitle = 'Live price unavailable; showing the last known price';
    referenceSub = <>{referenceSub}<span className="sr-only">, last known price</span></>;
  }

  return (
    <>
      <td className={styles.num}>
        <TwoLine
          main={formatUsd(snapshot.onchainPerShare)}
          mainClass={price}
          subTitle={formatLocalTime(snapshot.ts)}
          sub={age >= STALE_AFTER_SEC ? <><span className="badge badge-warning">Stale</span> {formatAge(age)}</> : formatAge(age)}
        />
      </td>
      <td className={styles.num}>
        <TwoLine
          main={snapshot.referencePrice === null ? '—' : formatUsd(snapshot.referencePrice)}
          mainClass={price}
          sub={referenceSub}
          subTitle={referenceTitle}
        />
      </td>
      <td className={styles.num}>
        {snapshot.gapBps === null ? (
          <TwoLine main="—" sub="No reference" mainClass={`${styles.bps} mono ${styles.flat}`} />
        ) : (
          <TwoLine main={<Bps bps={snapshot.gapBps} />} sub={gapLabel(snapshot.gapBps, snapshot.gapKind)} mainClass={`${styles.bps} mono ${toneOf(snapshot.gapBps)}`} />
        )}
      </td>
      <td className={styles.num}>
        <ExitCell asset={asset} snapshot={snapshot} />
      </td>
    </>
  );
}

export function ScreenerTableRow({ row, nowSec }: { row: ScreenerRow; nowSec: number }) {
  const { asset, snapshot } = row;
  const navigate = useNavigate();
  const href = `/assets/${asset.mint}`;

  const onRowClick = (e: MouseEvent<HTMLTableRowElement>) => {
    if ((e.target as Element).closest('a')) return;
    navigate(href);
  };

  return (
    <tr className={asset.tradable ? styles.row : `${styles.row} ${styles.untradable}`} onClick={onRowClick}>
      <th scope="row" className={styles.assetCell}>
        <div className={styles.asset}>
          <span className={styles.tok} aria-hidden="true">
            <img src={asset.image} alt="" width={28} height={28} onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
            <span className={styles.issuerDot}>{asset.issuer.charAt(0)}</span>
          </span>
          <span>
            <Link className={styles.assetName} to={href}>{asset.name}</Link>
            <span className={styles.assetSub}>
              {asset.issuer} · <span className="mono">{asset.referenceSymbol}</span>
              {!asset.tradable && <> <span className="badge badge-neutral">Untradable</span></>}
            </span>
          </span>
        </div>
      </th>
      {snapshot ? (
        <SnapshotCells asset={asset} snapshot={snapshot} nowSec={nowSec} />
      ) : (
        <td colSpan={4} className={styles.awaiting}>Awaiting first price</td>
      )}
    </tr>
  );
}
