import type { MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import type { Asset, ScreenerRow, Snapshot } from '@server/types';
import { UNTRADABLE_COPY, formatUsd, gapLabel, toneClass } from '../format';
import { Bps, GapLeft, ReferenceAge, SnapshotAge, TwoLine } from './NumericCells';
import { TokenIcon } from './TokenIcon';
import styles from './ScreenerTableRow.module.css';

function ExitCell({ asset, snapshot }: { asset: Asset; snapshot: Snapshot }) {
  if (!asset.tradable) {
    return <TwoLine main="—" mainClass="bps mono flat" sub={asset.untradableReason ? UNTRADABLE_COPY[asset.untradableReason] : 'No quote'} />;
  }
  const { gapBps, exitBps, exitFailure } = snapshot;
  if (exitFailure === 'no_route') return <span className="bps flat">No route</span>;
  if (exitFailure === 'request_failed') return <span className="bps flat">Unavailable</span>;
  if (exitBps === null || gapBps === null || gapBps === 0) return <span className="bps mono flat">—</span>;
  return <GapLeft gapBps={gapBps} leftBps={exitBps} />;
}

function SnapshotCells({ asset, snapshot, nowSec }: { asset: Asset; snapshot: Snapshot; nowSec: number }) {
  return (
    <>
      <td className="num">
        <TwoLine main={formatUsd(snapshot.onchainPerShare)} mainClass="price mono" sub={<SnapshotAge ts={snapshot.ts} nowSec={nowSec} />} />
      </td>
      <td className="num">
        <TwoLine
          main={snapshot.referencePrice === null ? '—' : formatUsd(snapshot.referencePrice)}
          mainClass="price mono"
          sub={<ReferenceAge snapshot={snapshot} nowSec={nowSec} />}
        />
      </td>
      <td className="num">
        {snapshot.gapBps === null ? (
          <TwoLine main="—" mainClass="bps mono flat" sub="No reference" />
        ) : (
          <TwoLine
            main={<Bps bps={snapshot.gapBps} />}
            mainClass={`bps mono ${toneClass(snapshot.gapBps)}`}
            sub={gapLabel(snapshot.gapBps, snapshot.gapKind)}
          />
        )}
      </td>
      <td className="num">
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
          <TokenIcon asset={asset} size="sm" muted={!asset.tradable} />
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
