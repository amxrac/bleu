import type { MarketState  } from '@server/types';

const BADGES: Record<MarketState, { label: string; tone: string }> = {
  open: { label: 'Open', tone: 'badge-success' },
  extended: { label: 'Extended hours', tone: 'badge-warning' },
  overnight: { label: 'Overnight', tone: 'badge-info' },
  closed: { label: 'Closed', tone: 'badge-neutral' },
};

export function MarketBadge({ state }: { state: MarketState | null }) {
  if (state === null) {
    return <span className="badge badge-neutral">Session unknown</span>;
  }
  const { label, tone } = BADGES[state];
  return (
    <span className={`badge ${tone}`}>
      {state === 'open' && <span className="dot" aria-hidden="true" />}
      {label}
    </span>
  );
}
