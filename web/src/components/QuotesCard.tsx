import { useEffect, useId, useState, type ReactNode } from 'react';
import type { Asset, DivergenceCheck, QuoteResult, Side, Snapshot } from '@server/types';
import { describeApiError } from '../api';
import { UNTRADABLE_COPY, formatAge, formatLocalTime, formatSizeUsd, formatUsd, formatBpsAsUnsignedPercent } from '../format';
import { useQuotes } from '../hooks/useAsset';
import { GapLeft, TwoLine } from './NumericCells';
import { Segmented } from './Segmented';
import styles from './QuotesCard.module.css';
import { CoinGeckoLink } from './CoinGeckoLink';

const SIDE_OPTIONS = [
  { value: 'buy', label: 'Buy' },
  { value: 'sell', label: 'Sell' },
] as const satisfies readonly { value: Side; label: string }[];

const AGE_TICK_MS = 5_000;
const SKELETON_ROWS = 3;
const COLUMNS = 5;

interface QuotesCardProps {
  asset: Asset;
  snapshot: Snapshot | null;
  capturable: Side | null;
  detailDivergence: DivergenceCheck | null;
}

export function QuotesCard({ asset, snapshot, capturable, detailDivergence }: QuotesCardProps) {
  const titleId = useId();
  const [chosenSide, setChosenSide] = useState<Side | null>(null);
  const side = chosenSide ?? capturable ?? 'buy';
  const enabled = asset.tradable && snapshot !== null;
  const { data, error, isPending, isFetching, dataUpdatedAt, refetch } = useQuotes(asset.mint, side, enabled);

  const [tickMs, setTickMs] = useState(() => Date.now());
  useEffect(() => {
    if (!data) return;
    const id = setInterval(() => setTickMs(Date.now()), AGE_TICK_MS);
    return () => clearInterval(id);
  }, [data]);
  const nowSec = Math.floor(Math.max(tickMs, dataUpdatedAt) / 1000);

  let body;
  if (!enabled) {
    const reason = asset.tradable
      ? 'Price unavailable, so no quotes.'
      : `No quotes. ${asset.untradableReason ? UNTRADABLE_COPY[asset.untradableReason] : 'Not tradable'}.`;
    body = <MessageRow>{reason}</MessageRow>;
  } else if (data) {
    body = data.quotes.map((result) => (
      <QuoteRow key={result.ok ? result.quote.sizeUsd : result.sizeUsd} result={result} snapshot={snapshot} side={side} capturable={capturable} nowSec={nowSec} />
    ));
  } else if (isPending) {
    body = Array.from({ length: SKELETON_ROWS }, (_, i) => (
      <tr key={i} aria-hidden="true">
        {Array.from({ length: COLUMNS }, (_, col) => (
          <td key={col} className={col === 0 ? undefined : 'num'}>
            <span className="sk" style={{ width: col === 0 ? 32 : 64, marginLeft: col === 0 ? undefined : 'auto' }} />
          </td>
        ))}
      </tr>
    ));
  } else if (error) {
    body = (
      <MessageRow>
        {describeApiError(error)}{' '}
        <button className={styles.linkBtn} type="button" onClick={() => void refetch()}>Try again</button>
      </MessageRow>
    );
  }

  const divergence = data ? data.divergence : detailDivergence;

  return (
    <section className="card" aria-labelledby={titleId}>
      <div className="card-head">
        <h2 id={titleId}>What you'd actually get</h2>
        {enabled && (
          <div className={styles.controls}>
            <Segmented label="Quote side" options={SIDE_OPTIONS} value={side} onChange={setChosenSide} />
            <button className={styles.linkBtn} type="button" onClick={() => void refetch()} disabled={isFetching}>
              {isFetching ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        )}
      </div>
      {enabled && capturable === null && <p className={styles.note}>No gap; showing {side} quotes</p>}
      <p className="sr-only" role="status">{enabled && isFetching ? 'Getting quotes from Jupiter…' : ''}</p>

      <div className={styles.scroll}>
        <table className={styles.table}>
          <caption className="sr-only">Executable price, gap left, price impact and fee for $1k, $10k and $50k trades</caption>
          <thead>
            <tr>
              <th scope="col">Size</th>
              <th scope="col" className="num">Executable price</th>
              <th scope="col" className="num">Gap left</th>
              <th scope="col" className="num">Impact</th>
              <th scope="col" className="num">Fee</th>
            </tr>
          </thead>
          <tbody>{body}</tbody>
        </table>
      </div>

      {data?.quotes.some((result) => result.ok && result.quote.router === 'jupiterz') && (
        <p className={styles.rfqNote}>Guaranteed price (market maker)</p>
      )}

      <p className={styles.context}>
        {divergence === null && 'No DEX pool price for this token.'}
        {divergence !== null && divergence.diverged && (
          <>
            <span className="badge badge-warning"><span aria-hidden="true">⚠</span> Prices disagree.</span> Another price source (CoinGecko's DEX pools)
            shows a price <strong>{formatBpsAsUnsignedPercent(divergence.divergenceBps)} different</strong> from what you can trade here.
            That source may be outdated or thinly traded. The executable prices above are what you'd actually get. Double-check before trading.
          </>
        )}
        {divergence !== null && !divergence.diverged &&
          `CoinGecko's DEX pools agree with this price (within ${formatBpsAsUnsignedPercent(divergence.thresholdBps)}).`}{' '}
        Source: <CoinGeckoLink />
      </p>
    </section>
  );
}

function MessageRow({ children }: { children: ReactNode }) {
  return (
    <tr>
      <td colSpan={COLUMNS} className={styles.message}>{children}</td>
    </tr>
  );
}

interface QuoteRowProps {
  result: QuoteResult;
  snapshot: Snapshot | null;
  side: Side;
  capturable: Side | null;
  nowSec: number;
}

function QuoteRow({ result, snapshot, side, capturable, nowSec }: QuoteRowProps) {
  if (!result.ok) {
    return (
      <tr>
        <th scope="row"><span className={styles.size}>{formatSizeUsd(result.sizeUsd)}</span></th>
        <td colSpan={COLUMNS - 1} className="num flat" title={result.message}>
          {result.reason === 'no_route' ? 'No route' : 'Unavailable'}
        </td>
      </tr>
    );
  }

  const { quote } = result;
  const gapBps = snapshot?.gapBps ?? null;
  let gapLeft;
  if (gapBps === null) gapLeft = <TwoLine main="—" mainClass="bps mono flat" sub="No reference" />;
  else if (gapBps === 0) gapLeft = <TwoLine main="—" mainClass="bps mono flat" sub="No gap" />;
  else if (side !== capturable) gapLeft = <TwoLine main="—" mainClass="bps mono flat" sub="This side pays the gap" />;
  else if (quote.realizedGapBps === null) gapLeft = <span className="bps mono flat">—</span>;
  else gapLeft = <GapLeft gapBps={gapBps} leftBps={quote.realizedGapBps} />;

  return (
    <tr>
      <th scope="row"><span className={styles.size}>{formatSizeUsd(quote.sizeUsd)}</span></th>
      <td className="num">
        <TwoLine main={formatUsd(quote.executablePrice)} mainClass="price mono" sub={formatAge(nowSec - quote.quotedAt)} subTitle={formatLocalTime(quote.quotedAt)} />
      </td>
      <td className="num">{gapLeft}</td>
      <td className="num">
        {quote.impactBps === null ? (
          <span className="price mono flat">—</span>
        ) : (
          <TwoLine
            main={<span title={formatBpsAsUnsignedPercent(quote.impactBps)}>{Math.round(Math.abs(quote.impactBps))} <span className="unit">bps</span></span>}
            mainClass="price mono"
            sub="price impact"
          />
        )}
      </td>
      <td className="num">
        {quote.feeBps === null ? (
          <span className="price mono flat">—</span>
        ) : (
          <TwoLine main={`≈ ${formatUsd((quote.sizeUsd * quote.feeBps) / 10_000)}`} mainClass="price mono" sub={`${quote.feeBps} bps`} />
        )}
      </td>
    </tr>
  );
}
