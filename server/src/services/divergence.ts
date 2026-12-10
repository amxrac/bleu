import type { DivergenceCheck } from "../types";
import { bpsChange } from "../lib/bps";

const DIVERGENCE_THRESHOLD_BPS = 100;

// cgPrice: CoinGecko price, USD per raw token (not divided by the multiplier).
// quotePrice: Jupiter mid, also USD per raw token. Pass the raw mid, not the per-share price:
// mixing units shows a fake divergence equal to the multiplier (~2.2% for Exxon).
// null = CoinGecko has no price for the mint; the UI shows "no DEX pool price"
export function checkDivergence(
  cgPrice: number | null,
  quotePrice: number,
): DivergenceCheck | null {
  if (cgPrice === null) return null;

  const divergenceBps = bpsChange(cgPrice, quotePrice);
  return {
    cgPrice,
    quotePrice,
    divergenceBps,
    thresholdBps: DIVERGENCE_THRESHOLD_BPS,
    diverged: Math.abs(divergenceBps) > DIVERGENCE_THRESHOLD_BPS,
  };
}
