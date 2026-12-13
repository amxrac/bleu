import {
  loadCgPrices,
  loadLatestSnapshot,
  loadMarketState,
  loadReferencePrices,
} from "../db/queries";
import type { Bindings } from "../env";
import { createCache } from "../lib/cache";
import type { Asset, Snapshot } from "../types";
import { effectiveMultiplier } from "./assets";
import { buildSnapshot } from "./premium";
import { getMidPrice } from "./quotes";

const LIVE_TTL_MS = 30_000;

type LiveResult =
  { ok: true; snapshot: Snapshot } | { ok: false; message: string };

const cached = createCache<LiveResult>(LIVE_TTL_MS);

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
  return cached(asset.mint, () => buildLive(env, asset));
}

export async function resolveSnapshot(
  env: Bindings,
  asset: Asset,
): Promise<{
  snapshot: Snapshot | null;
  live: boolean;
  liveError: string | null;
}> {
  const stored = await loadLatestSnapshot(env.DB, asset.mint);
  if (stored) return { snapshot: stored, live: false, liveError: null };

  const live = await liveSnapshot(env, asset);
  return live.ok
    ? { snapshot: live.snapshot, live: true, liveError: null }
    : { snapshot: null, live: true, liveError: live.message };
}

export const midRawPrice = (snapshot: Snapshot): number =>
  snapshot.onchainPerShare * snapshot.multiplier;
