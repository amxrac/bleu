import type { CSSProperties, ReactNode } from 'react';
import type { Snapshot } from '@server/types';
import { STALE_AFTER_SEC, formatAge, formatBps, formatBpsAsPercent, formatLocalTime, toneClass } from '../format';

export function TwoLine({ main, mainClass, sub, subTitle }: { main: ReactNode; mainClass: string; sub: ReactNode; subTitle?: string }) {
  return (
    <div className="cell-2">
      <span className={mainClass}>{main}</span>
      <span className="cell-sub" title={subTitle}>{sub}</span>
    </div>
  );
}

export function Bps({ bps }: { bps: number }) {
  return (
    <span title={formatBpsAsPercent(bps)}>
      {formatBps(bps)} <span className="unit">bps</span>
    </span>
  );
}

export function GapLeft({ gapBps, leftBps }: { gapBps: number; leftBps: number }) {
  const rounded = Math.round(leftBps);
  if (rounded === 0) return <TwoLine main="Gap gone" mainClass="bps flat" sub="costs about equal the gap" />;
  if (Math.sign(rounded) !== Math.sign(gapBps)) {
    return <TwoLine main="Gap gone" mainClass="bps flat" sub={`costs exceed by ${Math.abs(rounded)} bps`} />;
  }
  const kept = Math.min(100, Math.max(0, Math.round((leftBps / gapBps) * 100)));
  return (
    <div className="cell-2">
      <span className="exit-wrap">
        <span className="meter" role="img" aria-label={`${kept}% of the gap kept`}>
          <i style={{ '--kept': `${kept}%` } as CSSProperties} />
        </span>
        <span className={`bps mono ${toneClass(leftBps)}`}><Bps bps={leftBps} /></span>
      </span>
      <span className="cell-sub">{kept}% kept</span>
    </div>
  );
}

export function SnapshotAge({ ts, nowSec }: { ts: number; nowSec: number }) {
  const age = nowSec - ts;
  return (
    <span title={formatLocalTime(ts)}>
      {age >= STALE_AFTER_SEC && <><span className="badge badge-warning">Stale</span> </>}
      {formatAge(age)}
    </span>
  );
}

export function ReferenceAge({ snapshot, nowSec }: { snapshot: Snapshot; nowSec: number }) {
  if (snapshot.referencePrice === null) return <>No reference</>;
  const age = snapshot.referenceAsOf === null ? '' : formatAge(nowSec - snapshot.referenceAsOf);
  if (snapshot.referenceSource === 'cache') {
    return (
      <span title="Live price unavailable; showing the last known price">
        {age}
        <span className="sr-only">, last known price</span>
      </span>
    );
  }
  return <span title={snapshot.referenceAsOf === null ? undefined : formatLocalTime(snapshot.referenceAsOf)}>{age}</span>;
}
