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
  const pct = (Math.abs(bps) / 100).toFixed(2);
  if (bps > 0) return `+${pct}%`;
  if (bps < 0) return `−${pct}%`;
  return "0.00%";
}

export function formatAge(seconds: number): string {
  if (seconds < 60) return `${Math.max(0, Math.round(seconds))} s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} h ago`;
  return `${Math.floor(seconds / 86_400)} d ago`;
}

export const formatLocalTime = (unixSeconds: number) =>
  new Date(unixSeconds * 1000).toLocaleString();

export const STALE_AFTER_SEC = 15 * 60;
