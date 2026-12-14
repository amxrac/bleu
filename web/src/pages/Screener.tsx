import { useState } from 'react';
import { Link } from 'react-router';
import type { ScreenerRow } from '@server/types';
import { ApiRequestError } from '../api';
import { HelpTip } from '../components/HelpTip';
import { StatePanel } from '../components/StatePanel';
import { formatAge, formatLocalTime } from '../format';
import { newestSnapshot, useScreener } from '../hooks/useScreener';
import { ScreenerTableRow } from '../components/ScreenerTableRow';
import styles from './Screener.module.css';

type SortKey = 'exit' | 'gap';
type SortDir = 'asc' | 'desc';
interface Sort { key: SortKey; dir: SortDir }

const SKELETON_ROWS = 10;
const SKELETON_NUM_WIDTHS = [64, 64, 52, 72];

const HELP: Record<SortKey, { label: string; text: string }> = {
  gap: {
    label: 'What is the gap?',
    text: 'On-chain price vs reference stock price, in basis points. 1 bps = 0.01%. + means the token trades above the reference.',
  },
  exit: {
    label: 'What is exit at $10k?',
    text: 'Gap left after trading $10,000 on the side that profits from the gap (sell at a premium, buy at a discount), net of price impact and fees. The bar shows how much of the gap survives. Updated every 5 minutes with the mid price.',
  },
};

function sortValue({ snapshot }: ScreenerRow, key: SortKey): number | null {
  if (snapshot === null || snapshot.gapBps === null) return null;
  if (key === 'gap') return Math.abs(snapshot.gapBps);
  if (snapshot.exitBps === null || snapshot.gapBps === 0) return null;
  return snapshot.exitBps * Math.sign(snapshot.gapBps);
}

function sortRows(rows: ScreenerRow[], sort: Sort): ScreenerRow[] {
  const dir = sort.dir === 'asc' ? 1 : -1;
  const keyed = rows.map((row) => {
    const value = sortValue(row, sort.key);
    let tier = 0;
    if (!row.asset.tradable) tier = 2;
    else if (value === null) tier = 1;
    return { row, value, tier, absGap: Math.abs(row.snapshot?.gapBps ?? 0) };
  });
  keyed.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier;
    if (a.value !== null && b.value !== null && a.value !== b.value) return (a.value - b.value) * dir;
    return b.absGap - a.absGap;
  });
  return keyed.map((k) => k.row);
}

function errorCopy(error: Error): string {
  if (!(error instanceof ApiRequestError)) return "Can't reach the server. Check your connection and try again.";
  if (error.status === 429) {
    return error.retryAfterSec === null ? 'Too many requests. Try again shortly.' : `Too many requests. Retry in ${error.retryAfterSec} s.`;
  }
  if (error.status >= 500) return 'Service unavailable. Try again.';
  return error.message;
}

interface SortHeaderProps {
  sortKey: SortKey;
  label: string;
  sort: Sort;
  onSort: (key: SortKey) => void;
}

function SortHeader({ sortKey, label, sort, onSort }: SortHeaderProps) {
  let ariaSort: 'ascending' | 'descending' | 'none' = 'none';
  let arrow = '↕';
  if (sort.key === sortKey) {
    ariaSort = sort.dir === 'asc' ? 'ascending' : 'descending';
    arrow = sort.dir === 'asc' ? '↑' : '↓';
  }
  return (
    <th scope="col" className={styles.num} aria-sort={ariaSort}>
      <button className={styles.sort} type="button" onClick={() => onSort(sortKey)}>
        {label}
        <span className={styles.arrow} aria-hidden="true">{arrow}</span>
      </button>
      <HelpTip label={HELP[sortKey].label} text={HELP[sortKey].text} />
    </th>
  );
}

function SkeletonRows() {
  return (
    <tbody aria-hidden="true">
      {Array.from({ length: SKELETON_ROWS }, (_, i) => (
        <tr key={i}>
          <td>
            <div className={styles.asset}>
              <span className="sk-circle" />
              <span className={styles.skLines}>
                <span className="sk" style={{ width: 90 + ((i * 23) % 60) }} />
                <span className="sk" style={{ width: 64, height: 8, marginTop: 6 }} />
              </span>
            </div>
          </td>
          {SKELETON_NUM_WIDTHS.map((width, col) => (
            <td key={col} className={styles.num}>
              <span className="sk" style={{ width, marginLeft: 'auto' }} />
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  );
}

export function Screener() {
  const { data, error, isPending, dataUpdatedAt, refetch } = useScreener();
  const [sort, setSort] = useState<Sort>({ key: 'exit', dir: 'desc' });
  const [query, setQuery] = useState('');

  const onSort = (key: SortKey) =>
    setSort((s) => ({ key, dir: s.key === key && s.dir === 'desc' ? 'asc' : 'desc' }));

  const nowSec = Math.floor(dataUpdatedAt / 1000);
  const newest = data ? newestSnapshot(data) : null;

  const q = query.trim().toLowerCase();
  const visible = data
    ? sortRows(
        data.filter(({ asset }) =>
          `${asset.name} ${asset.issuer} ${asset.tokenSymbol} ${asset.referenceSymbol}`.toLowerCase().includes(q),
        ),
        sort,
      )
    : [];

  let body = null;
  if (isPending) body = <SkeletonRows />;
  else if (data) body = <tbody>{visible.map((row) => <ScreenerTableRow key={row.asset.mint} row={row} nowSec={nowSec} />)}</tbody>;

  let panel = null;
  if (!isPending && data === undefined && error) {
    panel = (
      <StatePanel kind="error" title="Unable to load the screener" actionLabel="Try again" onAction={() => void refetch()}>
        {errorCopy(error)}
      </StatePanel>
    );
  } else if (data?.length === 0) {
    panel = (
      <StatePanel kind="empty" title="No data yet" actionLabel="Check again" onAction={() => void refetch()}>
        No tokenized stocks have been discovered yet. They appear here after the first price update.
      </StatePanel>
    );
  } else if (data && visible.length === 0) {
    panel = (
      <StatePanel kind="noMatch" title="No tokens match" actionLabel="Clear search" onAction={() => setQuery('')}>
        No token matches "{query.trim()}". Clear the search to see all {data.length}.
      </StatePanel>
    );
  }

  let footStatus = null;
  if (isPending) {
    footStatus = <span role="status">Loading stocks…</span>;
  } else if (data && visible.length > 0) {
    const untradable = visible.filter((row) => !row.asset.tradable).length;
    const count = visible.length < data.length ? `Showing ${visible.length} of ${data.length}` : `${data.length} stocks`;
    footStatus = <span>{count}{untradable > 0 && ` · ${untradable} untradable`}</span>;
  }

  return (
    <>
      <div className={styles.pageHead}>
        <div>
          <h1 className={styles.title}>Screener</h1>
          <p className={styles.lede}>
            Tokenized stocks on Solana don't always trade at the real stock price. Bleu shows the gap, and how much
            of it you'd actually keep if you traded. <Link to="/how-it-works">How it works →</Link>
          </p>
        </div>
        {newest && (
          <span className={styles.fresh} title={formatLocalTime(newest.ts)}>
            Updated {formatAge(nowSec - newest.ts)}
          </span>
        )}
      </div>

      <div className={styles.toolbar}>
        <div className={styles.search}>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <circle cx="7" cy="7" r="5" stroke="currentColor" strokeWidth="1.5" />
            <path d="M11 11l3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <label htmlFor="q" className="sr-only">Search assets or issuers</label>
          <input id="q" type="search" placeholder="Search asset or issuer" autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
      </div>

      <section className={styles.tableCard} aria-labelledby="screener-caption">
        <div className={styles.tableScroll}>
          <table className={styles.table}>
            <caption id="screener-caption" className="sr-only">
              Tokenized stocks on Solana, with on-chain price, reference price, gap and executable exit at $10,000
            </caption>
            <thead>
              <tr>
                <th scope="col">Asset</th>
                <th scope="col" className={styles.num}>On-chain price</th>
                <th scope="col" className={styles.num}>Reference</th>
                <SortHeader sortKey="gap" label="Gap" sort={sort} onSort={onSort} />
                <SortHeader sortKey="exit" label="Exit at $10k" sort={sort} onSort={onSort} />
              </tr>
            </thead>
            {body}
          </table>
        </div>
        {panel}
        {footStatus && (
          <div className={styles.tableFoot}>
            {footStatus}
            <span>Exit assumes you trade the side that profits: sell at a premium, buy at a discount.</span>
          </div>
        )}
      </section>
    </>
  );
}
