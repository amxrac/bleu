import { useState } from 'react';
import { Link } from 'react-router';
import styles from './Screener.module.css';
import { HelpTip } from '../components/HelpTip';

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

interface SortHeaderProps {
  sortKey: SortKey;
  label: string;
  sort: Sort;
  onSort: (key: SortKey) => void;
}

function SortHeader({ sortKey, label, sort, onSort }: SortHeaderProps) {
  const active = sort.key === sortKey;
  let ariaSort: 'ascending' | 'descending' | 'none' = 'none';
  let arrow = '↕';
  if (active) {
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

export function Screener() {
  const [sort, setSort] = useState<Sort>({ key: 'exit', dir: 'desc' });

  const onSort = (key: SortKey) =>
    setSort((s) => ({ key, dir: s.key === key && s.dir === 'desc' ? 'asc' : 'desc' }));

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
      </div>

      <div className={styles.toolbar}>
        <div className={styles.search}>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <circle cx="7" cy="7" r="5" stroke="currentColor" strokeWidth="1.5" />
            <path d="M11 11l3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <label htmlFor="q" className="sr-only">Search assets or issuers</label>
          <input id="q" type="search" placeholder="Search asset or issuer" autoComplete="off" />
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
          </table>
        </div>
        <div className={styles.tableFoot}>
          <span role="status">Loading stocks…</span>
          <span>Exit assumes you trade the side that profits: sell at a premium, buy at a discount.</span>
        </div>
      </section>
    </>
  );
}
