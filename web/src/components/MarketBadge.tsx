import type { MarketState } from '@server/types';
import { marketStateLabel } from '../format';
import { Tooltip } from './Tooltip';
import styles from './MarketBadge.module.css';

const BADGES: Record<MarketState, { tone: string; explain: string }> = {
  open: { tone: 'badge-success', explain: 'Regular US trading hours (9:30 AM–4 PM ET). Gaps compare with the live stock price.' },
  extended: { tone: 'badge-warning', explain: 'Pre-market or after-hours trading. Thin volume. Gaps compare with the last close.' },
  overnight: { tone: 'badge-info', explain: "The US stock market's overnight session (9 PM–4 AM ET). Trading is thin, and gaps compare with the last close." },
  closed: { tone: 'badge-neutral', explain: 'The US stock market is closed. Gaps compare with the last close.' },
};
const UNKNOWN = { tone: 'badge-neutral', explain: "The US market session couldn't be determined right now." };

export function MarketBadge({ state }: { state: MarketState | null }) {
  const { tone, explain } = state === null ? UNKNOWN : BADGES[state];
  return (
    <Tooltip text={explain} className={`badge ${tone} ${styles.trigger}`}>
      {state === 'open' && <span className="dot" aria-hidden="true" />}
      <span className={styles.prefix}>US market · </span>
      {marketStateLabel(state)}
    </Tooltip>
  );
}
