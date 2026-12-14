import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import type { Asset, Side, Snapshot } from '@server/types';
import { ApiRequestError, describeApiError } from '../api';
import { HistoryCard } from '../components/HistoryCard';
import { MarketBadge } from '../components/MarketBadge';
import { ReferenceAge, SnapshotAge } from '../components/NumericCells';
import { QuotesCard } from '../components/QuotesCard';
import { StatePanel } from '../components/StatePanel';
import { TokenIcon } from '../components/TokenIcon';
import { TradeDrawer } from '../components/TradeDrawer';
import {
  UNTRADABLE_COPY,
  capturableSide,
  formatBps,
  formatBpsAsPercent,
  formatLocalTime,
  formatUsd,
  gapLabel,
  shortAddress,
  toneClass,
} from '../format';
import { useAssetDetail } from '../hooks/useAsset';
import styles from './AssetDetail.module.css';

const COPIED_MS = 2_000;

const CAPTURE_HINT: Record<Side, string> = {
  sell: 'Selling profits from the gap',
  buy: 'Buying profits from the gap',
};

export function AssetDetail() {
  const { mint } = useParams();
  return <AssetView key={mint} mint={mint!} />;
}

function AssetView({ mint }: { mint: string }) {
  const navigate = useNavigate();
  const { data, error, isPending, isError, dataUpdatedAt, refetch } = useAssetDetail(mint);

  if (isPending) {
    return (
      <>
        <Crumbs current="Loading…" />
        <DetailSkeleton />
      </>
    );
  }
  if (isError && data === undefined) {
    if (error instanceof ApiRequestError && (error.status === 400 || error.status === 404)) {
      return (
        <StatePanel kind="noMatch" title="Asset not found" actionLabel="Back to screener" onAction={() => navigate('/')}>
          {error.message}
        </StatePanel>
      );
    }
    return (
      <StatePanel kind="error" title="Unable to load this asset" actionLabel="Try again" onAction={() => void refetch()}>
        {describeApiError(error)}
      </StatePanel>
    );
  }

  const { asset, snapshot, live, liveError, divergence, alsoOn } = data;
  const nowSec = Math.floor(dataUpdatedAt / 1000);
  const capturable = capturableSide(snapshot?.gapBps ?? null);

  return (
    <>
      <title>{`bleu · ${asset.tokenSymbol}`}</title>
      <Crumbs current={`${asset.name} · ${asset.issuer}`} />

      <div className={styles.head}>
        <div className={styles.identity}>
          <TokenIcon asset={asset} size="lg" muted={false} />
          <div>
            <h1 className={styles.title}>{asset.name}</h1>
            <div className={styles.meta}>
              <span>{asset.issuer} · <span className="mono">{asset.tokenSymbol}</span></span>
              <CopyMint mint={asset.mint} />
              {snapshot && <MarketBadge state={snapshot.marketState} />}
              {snapshot && <span>Updated <SnapshotAge ts={snapshot.ts} nowSec={nowSec} /></span>}
              {live && <span className="badge badge-info">Live price</span>}
            </div>
            {alsoOn.length > 0 && <AlsoOn assets={alsoOn} />}
          </div>
        </div>
        <TradeAction asset={asset} gapBps={snapshot?.gapBps ?? null} />
      </div>

      <Headline snapshot={snapshot} liveError={liveError} nowSec={nowSec} />

      <div className={styles.grid}>
        <div className={styles.col}>
          <QuotesCard asset={asset} snapshot={snapshot} capturable={capturable} detailDivergence={divergence} />
          <HistoryCard asset={asset} alsoOn={alsoOn} />
        </div>
        <RiskCard asset={asset} snapshot={snapshot} />
      </div>
    </>
  );
}

function Crumbs({ current }: { current: string }) {
  return (
    <nav className={styles.crumbs} aria-label="Breadcrumb">
      <Link to="/">Screener</Link>
      <span aria-hidden="true">/</span>
      <span aria-current="page">{current}</span>
    </nav>
  );
}

function CopyMint({ mint }: { mint: string }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    if (status === 'idle') return;
    const id = setTimeout(() => setStatus('idle'), COPIED_MS);
    return () => clearTimeout(id);
  }, [status]);

  const copy = () => navigator.clipboard.writeText(mint).then(() => setStatus('copied'), () => setStatus('failed'));

  let text = shortAddress(mint);
  if (status === 'copied') text = 'Copied';
  if (status === 'failed') text = "Couldn't copy";

  return (
    <>
      <button className={styles.copy} type="button" onClick={copy} aria-label={`Copy mint address ${mint}`} title={mint}>
        {text}
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <rect x="5" y="5" width="9" height="9" rx="2" stroke="currentColor" strokeWidth="1.5" />
          <path d="M11 3.5V3a1 1 0 0 0-1-1H3a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h.5" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
      <span className="sr-only" aria-live="polite">{status === 'idle' ? '' : text}</span>
    </>
  );
}

function AlsoOn({ assets }: { assets: Asset[] }) {
  return (
    <nav className={styles.also} aria-label="Same stock from other issuers">
      <span>Also on:</span>
      {assets.map((a) => (
        <Link key={a.mint} to={`/assets/${a.mint}`}>
          {a.issuer}
          {a.isPrimary && <span className="badge badge-info">Primary</span>}
          {!a.tradable && <span className="badge badge-neutral">Untradable</span>}
        </Link>
      ))}
    </nav>
  );
}

function TradeAction({ asset, gapBps }: { asset: Asset; gapBps: number | null }) {
  const [open, setOpen] = useState(false);
  const capturable = capturableSide(gapBps);

  if (!asset.tradable || asset.decimals === null) {
    return (
      <div className={styles.trade}>
        <button className="btn btn-primary btn-lg" type="button" disabled>Trade</button>
        <span className={styles.tradeWhy}>
          Untradable: {asset.untradableReason ? UNTRADABLE_COPY[asset.untradableReason] : 'reason unknown'}
        </span>
      </div>
    );
  }
  return (
    <div className={styles.trade}>
      <button className="btn btn-primary btn-lg" type="button" onClick={() => setOpen(true)}>Trade {asset.tokenSymbol}</button>
      <span className={styles.tradeNote}>{capturable ? CAPTURE_HINT[capturable] : 'No gap to profit from'}</span>
      {open && <TradeDrawer asset={asset} decimals={asset.decimals} gapBps={gapBps} onClose={() => setOpen(false)} />}
    </div>
  );
}

function Headline({ snapshot, liveError, nowSec }: { snapshot: Snapshot | null; liveError: string | null; nowSec: number }) {
  let gapMain = <span className="flat">—</span>;
  let gapSub: ReactNode = 'No reference';
  if (snapshot === null) {
    gapSub = liveError ? <span title={liveError}>No price: no trading route for this token right now.</span> : 'Price unavailable';
  } else if (snapshot.gapBps !== null) {
    gapMain = (
      <span className={toneClass(snapshot.gapBps)}>
        {formatBps(snapshot.gapBps)}
        <span className="unit"> bps</span>
      </span>
    );
    gapSub = `${formatBpsAsPercent(snapshot.gapBps)} · ${gapLabel(snapshot.gapBps, snapshot.gapKind)}`;
  }

  return (
    <section className={styles.headline} aria-label="Gap and prices">
      <div className={styles.stat}>
        <span className={styles.statLabel}>Gap</span>
        <span className={styles.statBig}>{gapMain}</span>
        <span className={styles.statSub}>{gapSub}</span>
      </div>
      <div className={styles.stat}>
        <span className={styles.statLabel}>On-chain price</span>
        <span className={styles.statMid}>{snapshot ? formatUsd(snapshot.onchainPerShare) : '—'}</span>
        <span className={styles.statSub}>Per share · Jupiter mid</span>
      </div>
      <div className={styles.stat}>
        <span className={styles.statLabel}>Reference</span>
        <span className={styles.statMid}>{snapshot?.referencePrice == null ? '—' : formatUsd(snapshot.referencePrice)}</span>
        <span className={styles.statSub}>{snapshot ? <ReferenceAge snapshot={snapshot} nowSec={nowSec} /> : 'No reference'}</span>
      </div>
    </section>
  );
}

function RiskCard({ asset, snapshot }: { asset: Asset; snapshot: Snapshot | null }) {
  const { multiplier, pendingMultiplier } = asset;
  return (
    <section className="card" aria-labelledby="risk-title">
      <div className="card-head">
        <h2 id="risk-title">Risks</h2>
      </div>
      <dl className={styles.kv}>
        <div className={styles.kvRow}>
          <dt>Session</dt>
          <dd>{snapshot ? <MarketBadge state={snapshot.marketState} /> : <span>Unknown</span>}</dd>
        </div>
        <div className={styles.kvRow}>
          <dt>Issuer</dt>
          <dd>
            <span>{asset.issuer}</span>
            <span className={styles.kvSub}>Creates the token and holds the real shares.</span>
          </dd>
        </div>
        {(multiplier !== 1 || pendingMultiplier !== null) && (
          <div className={styles.kvRow}>
            <dt>Multiplier</dt>
            <dd>
              <span className="mono">1 token = {multiplier.toFixed(4)} shares</span>
              <span className={styles.kvSub}>
                {pendingMultiplier
                  ? `Changes to ${pendingMultiplier.value.toFixed(4)} on ${formatLocalTime(pendingMultiplier.effectiveAt)}.`
                  : 'Prices are already shown per share.'}
              </span>
            </dd>
          </div>
        )}
        <div className={styles.kvRow}>
          <dt>Redemption</dt>
          <dd>Issuer-gated. Only the issuer's onboarded accounts can redeem tokens for shares. Bleu can't redeem for you.</dd>
        </div>
      </dl>
    </section>
  );
}

function DetailSkeleton() {
  const block = (width: string, height: number) => <span className="sk-block" style={{ width, height }} />;
  return (
    <div aria-hidden="true">
      <div className={styles.head}>
        <div className={styles.identity}>
          <span className="sk-circle" style={{ width: 48, height: 48 }} />
          <div className={styles.skStack}>{block('180px', 28)}{block('320px', 14)}</div>
        </div>
        {block('160px', 40)}
      </div>
      <div className={styles.headline}>
        <div className={styles.stat}>{block('40px', 12)}{block('180px', 40)}{block('80%', 12)}</div>
        <div className={styles.stat}>{block('80px', 12)}{block('140px', 28)}</div>
        <div className={styles.stat}>{block('80px', 12)}{block('140px', 28)}</div>
      </div>
      <div className={styles.grid}>
        <div className={styles.col}>{block('100%', 260)}{block('100%', 300)}</div>
        {block('100%', 380)}
      </div>
    </div>
  );
}
