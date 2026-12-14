import type {
  GapKind,
  MarketState,
  Side,
  UntradableReason,
} from "@server/types";

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const formatUsd = (value: number) => usd.format(value);

export function formatBps(bps: number): string {
  const rounded = Math.round(bps);
  if (rounded > 0) return `+${rounded}`;
  if (rounded < 0) return `−${-rounded}`;
  return "0";
}

export function formatBpsAsPercent(bps: number): string {
  const pct = formatBpsAsUnsignedPercent(bps);
  if (bps > 0) return `+${pct}`;
  if (bps < 0) return `−${pct}`;
  return pct;
}

export const formatBpsAsUnsignedPercent = (bps: number) =>
  `${(Math.abs(bps) / 100).toFixed(2)}%`;

export function formatAge(seconds: number): string {
  if (seconds < 60) return `${Math.max(0, Math.round(seconds))} s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} h ago`;
  return `${Math.floor(seconds / 86_400)} d ago`;
}

export const formatLocalTime = (unixSeconds: number) =>
  new Date(unixSeconds * 1000).toLocaleString();

export const STALE_AFTER_SEC = 15 * 60;

export function toneClass(n: number): string {
  if (n > 0) return "pos";
  if (n < 0) return "neg";
  return "flat";
}

export const formatSizeUsd = (sizeUsd: number) =>
  sizeUsd >= 1000 && sizeUsd % 1000 === 0
    ? `$${sizeUsd / 1000}k`
    : formatUsd(sizeUsd);

export const shortAddress = (mint: string) =>
  `${mint.slice(0, 4)}…${mint.slice(-4)}`;

export function gapLabel(gapBps: number, gapKind: GapKind | null): string {
  switch (gapKind) {
    case "premium":
      if (gapBps > 0) return "Premium";
      if (gapBps < 0) return "Discount";
      return "At par";
    case "vs_extended":
      return "vs overnight/extended price (thin)";
    case "vs_last_close":
      return "vs last close";
    case null:
      return "No reference";
  }
}

export const MARKET_STATE_LABEL: Record<MarketState, string> = {
  open: "Open",
  extended: "Extended hours",
  overnight: "Overnight",
  closed: "Closed",
};
export const marketStateLabel = (state: MarketState | null) =>
  state === null ? "Session unknown" : MARKET_STATE_LABEL[state];

export const UNTRADABLE_COPY: Record<UntradableReason, string> = {
  decimals_unknown: "Token decimals unknown",
  no_price: "No price",
  no_route: "No route",
};

export function capturableSide(gapBps: number | null): Side | null {
  if (gapBps === null || gapBps === 0) return null;
  return gapBps > 0 ? "sell" : "buy";
}
