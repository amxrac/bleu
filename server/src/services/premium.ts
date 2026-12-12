import { effectiveMultiplier } from "./assets";
import type {
  Asset,
  GapKind,
  MarketState,
  ReferencePrice,
  Side,
  Snapshot,
} from "../types";
import { bpsChange } from "../lib/bps";

const REFERENCE_FRESH_SEC = 15 * 60;

export function toGapKind(
  marketState: MarketState | null,
  reference: ReferencePrice,
  nowSec: number,
): GapKind {
  if (nowSec - reference.asOf > REFERENCE_FRESH_SEC) return "vs_last_close";
  if (marketState === "closed") return "vs_last_close";
  return marketState === "open" ? "premium" : "vs_extended";
}

export function computePremium(
  asset: Asset,
  onchainRawPrice: number,
  reference: ReferencePrice | null,
  marketState: MarketState | null,
  nowSec: number,
): Pick<Snapshot, "onchainPerShare" | "multiplier" | "gapBps" | "gapKind"> {
  const multiplier = effectiveMultiplier(asset, nowSec);
  const onchainPerShare = onchainRawPrice / multiplier;

  if (!reference)
    return { onchainPerShare, multiplier, gapBps: null, gapKind: null };

  return {
    onchainPerShare,
    multiplier,
    gapBps: bpsChange(reference.price, onchainPerShare),
    gapKind: toGapKind(marketState, reference, nowSec),
  };
}

export function capturableSide(gapBps: number | null): Side | null {
  if (gapBps === null || gapBps === 0) return null;
  return gapBps > 0 ? "sell" : "buy";
}

// Snapshot fields shared by the mid cron and live snapshots; the exit quote is added by the caller
export function buildSnapshot(
  asset: Asset,
  midRawPrice: number,
  reference: ReferencePrice | null,
  marketState: MarketState | null,
  cgRawPrice: number | null,
  ts: number,
): Omit<Snapshot, "exitBps" | "exitFailure"> {
  return {
    mint: asset.mint,
    rwaId: asset.rwaId,
    ts,
    referencePrice: reference?.price ?? null,
    referenceSource: reference?.source ?? null,
    referenceAsOf: reference?.asOf ?? null,
    marketState,
    liquidityUsd: null,
    cgRawPrice,
    ...computePremium(asset, midRawPrice, reference, marketState, ts),
  };
}
