import {
  loadCgPrices,
  loadMarketState,
  loadReferencePrices,
} from "../db/queries";
import type { Bindings } from "../env";
import type { Asset, Snapshot } from "../types";
import { effectiveMultiplier } from "./assets";
import { buildSnapshot } from "./premium";
import { getMidPrice } from "./quotes";

const LIVE_TTL_MS = 30_000;

type LiveResult =
  { ok: true; snapshot: Snapshot } | { ok: false; message: string };

const cache = new Map<
  string,
  { expiresAt: number; result: Promise<LiveResult> }
>();

async function buildLive(env: Bindings, asset: Asset): Promise<LiveResult> {
  if (!asset.tradable || asset.decimals === null) {
    return {
      ok: false,
      message: `Not tradable: ${asset.untradableReason ?? "unknown reason"}`,
    };
  }
  const ts = Math.floor(Date.now() / 1000);
  const token = {
    mint: asset.mint,
    decimals: asset.decimals,
    multiplier: effectiveMultiplier(asset, ts),
  };

  const [mid, references, cgPrices, marketState] = await Promise.all([
    getMidPrice(env.JUP_API_KEY, token),
    loadReferencePrices(env.DB),
    loadCgPrices(env.DB),
    loadMarketState(env.DB),
  ]);
  if (!mid.ok) return { ok: false, message: mid.message };

  const reference = references[asset.referenceSymbol] ?? null;
  const base = buildSnapshot(
    asset,
    mid.midRawPrice,
    reference,
    marketState,
    cgPrices[asset.mint] ?? null,
    ts,
  );
  return { ok: true, snapshot: { ...base, exitBps: null, exitFailure: null } };
}

export function liveSnapshot(env: Bindings, asset: Asset): Promise<LiveResult> {
  const now = Date.now();
  const hit = cache.get(asset.mint);
  if (hit && hit.expiresAt > now) return hit.result;

  const result = buildLive(env, asset);
  cache.set(asset.mint, { expiresAt: now + LIVE_TTL_MS, result });
  result.catch(() => {
    if (cache.get(asset.mint)?.result === result) cache.delete(asset.mint);
  });
  return result;
}
