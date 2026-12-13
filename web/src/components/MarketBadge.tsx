import type { Snapshot } from '@server/types';

type MarketState = NonNullable<Snapshot['marketState']>;

const BADGES: Record<MarketState, { label: string; tone: string }> = {
  open: { label: 'Open', tone: 'badge-success' },
  extended: { label: 'Extended hours', tone: 'badge-warning' },
  overnight: { label: 'Overnight', tone: 'badge-info' },
  closed: { label: 'Closed', tone: 'badge-neutral' },
};

export function MarketBadge({ state }: { state: Snapshot['marketState'] }) {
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
