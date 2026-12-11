import { getSolanaTokenPrices } from "../clients/coingecko";
import { getQuotes as getReferenceQuotes } from "../clients/finnhub";
import rwaConfig from "../config/rwa-ids.json";
import { CRONS } from "../crons";
import {
  deleteSnapshotsBefore,
  loadAssets,
  loadCgPrices,
  loadMarketState,
  loadPrimaryAssets,
  loadReferencePrices,
  markReferencesCached,
  saveAssets,
  saveCgPrices,
  saveMarketState,
  saveReferencePrices,
  saveSnapshots,
} from "../db/queries";
import type { Bindings } from "../env";
import { sleep } from "../lib/sleep";
import {
  SCREENER_SIZE_USD,
  type ReferencePrice,
  type Snapshot,
} from "../types";
import { discoverAssets, effectiveMultiplier } from "./assets";
import { getMarketState } from "./market-state";
import { capturableSide, computePremium } from "./premium";
import {
  getMidPrice,
  getQuotes,
  JUPITER_MIN_INTERVAL_MS,
  type QuoteToken,
} from "./quotes";

const SNAPSHOT_RETENTION_SEC = 7 * 24 * 60 * 60;

const nowSec = () => Math.floor(Date.now() / 1000);

// Cron 1: Finnhub status + quotes, CoinGecko prices → poll-state tables.
// ~22 external calls (1 status, ~20 quotes, 1 CoinGecko for all ~60 mints), 5 D1 queries
async function runPoll(env: Bindings): Promise<void> {
  const assets = await loadAssets(env.DB);
  if (assets.length === 0) {
    console.warn("poll: no assets; has discovery run?");
    return;
  }
  const fetchedAt = nowSec();

  const market = await getMarketState(env.FINNHUB_API_KEY);
  if (!market.ok) console.warn(`poll: market state unknown: ${market.message}`);
  await saveMarketState(env.DB, market.ok ? market.state : null, fetchedAt);

  const symbols = [...new Set(assets.map((a) => a.referenceSymbol))];
  const { prices, failed } = await getReferenceQuotes(
    env.FINNHUB_API_KEY,
    symbols,
  );
  // null without a failure = Finnhub has no data for the symbol (e.g. pre-IPO); nothing to store
  const fresh = Object.values(prices).filter(
    (p): p is ReferencePrice => p !== null,
  );
  await saveReferencePrices(env.DB, fresh, fetchedAt);
  await markReferencesCached(
    env.DB,
    failed.map((f) => f.symbol),
  );

  // All mints, not just primaries: non-primary detail pages need divergence too (≤100 mints = 1 call).
  // On failure the previous rows stay; only divergence uses them
  const cgPrices = await getSolanaTokenPrices(
    env.COINGECKO_API_KEY,
    assets.map((a) => a.mint),
  ).catch((err: Error) => err);
  if (cgPrices instanceof Error)
    console.warn(`poll: CoinGecko prices failed: ${cgPrices.message}`);
  else await saveCgPrices(env.DB, cgPrices, fetchedAt);

  console.log(
    `poll: ${fresh.length}/${symbols.length} references, ${failed.length} failed` +
      (failed.length > 0
        ? ` (${failed.map((f) => `${f.symbol}: ${f.error}`).join("; ")})`
        : ""),
  );
}

// $10k exit on the capturable side; sized from the mid, so no CoinGecko price is needed
async function quoteExit(
  apiKey: string,
  token: QuoteToken,
  gapBps: number | null,
  midRawPrice: number,
  cgRawPrice: number | null,
  referencePrice: number | null,
): Promise<Pick<Snapshot, "exitBps" | "exitFailure">> {
  const side = capturableSide(gapBps);
  if (side === null) return { exitBps: null, exitFailure: null };

  await sleep(JUPITER_MIN_INTERVAL_MS);
  const [exit] = await getQuotes(apiKey, token, side, [SCREENER_SIZE_USD], {
    rawTokenPrice: midRawPrice,
    onchainPerShare: cgRawPrice === null ? null : cgRawPrice / token.multiplier,
    referencePrice,
  });
  return exit.ok
    ? { exitBps: exit.quote.realizedGapBps, exitFailure: null }
    : { exitBps: null, exitFailure: exit.reason };
}

// Crons 2 and 3: Jupiter mid + $10k exit per primary mint → premium → snapshot.
// Each half takes every other primary (sorted by mint): ~10 mints × 3 Jupiter calls, 1 s apart; 5 D1 queries
async function runMids(env: Bindings, half: 0 | 1): Promise<void> {
  const [primaries, references, cgPrices, marketState] = await Promise.all([
    loadPrimaryAssets(env.DB),
    loadReferencePrices(env.DB),
    loadCgPrices(env.DB),
    loadMarketState(env.DB),
  ]);
  const assets = primaries.filter((_, i) => i % 2 === half);
  const ts = nowSec();
  const snapshots: Snapshot[] = [];
  const failed: string[] = [];

  for (const [i, asset] of assets.entries()) {
    // tradable implies known decimals; the null check narrows the type
    if (!asset.tradable || asset.decimals === null) continue;
    if (i > 0) await sleep(JUPITER_MIN_INTERVAL_MS);

    const token = {
      mint: asset.mint,
      decimals: asset.decimals,
      multiplier: effectiveMultiplier(asset, ts),
    };
    const mid = await getMidPrice(env.JUP_API_KEY, token);
    if (!mid.ok) {
      failed.push(`${asset.mint}: ${mid.message}`);
      continue;
    }

    const reference = references[asset.referenceSymbol] ?? null;
    const cgRawPrice = cgPrices[asset.mint] ?? null;
    const premium = computePremium(
      asset,
      mid.midRawPrice,
      reference,
      marketState,
      ts,
    );
    const exit = await quoteExit(
      env.JUP_API_KEY,
      token,
      premium.gapBps,
      mid.midRawPrice,
      cgRawPrice,
      reference?.price ?? null,
    );

    snapshots.push({
      mint: asset.mint,
      rwaId: asset.rwaId,
      ts,
      referencePrice: reference?.price ?? null,
      referenceSource: reference?.source ?? null,
      referenceAsOf: reference?.asOf ?? null,
      marketState,
      liquidityUsd: null, // no liquidity source yet
      cgRawPrice,
      ...premium,
      ...exit,
    });
  }

  // A mint whose mid failed keeps its previous latest row; the UI shows each row's age from ts
  await saveSnapshots(env.DB, snapshots);
  console.log(
    `mids[${half}]: ${snapshots.length}/${assets.length} snapshots` +
      (failed.length > 0 ? `; failed: ${failed.join("; ")}` : ""),
  );
}

// Cron 4 (daily): rediscover assets (decimals, multipliers, primary token) + purge old snapshots.
// ~21 external calls (1 CoinGecko per RWA, 1 RPC), 3 D1 queries
async function runDiscovery(env: Bindings): Promise<void> {
  const { assets, failed } = await discoverAssets(
    env.COINGECKO_API_KEY,
    env.SOLANA_RPC_URL,
    rwaConfig.rwaIds,
  );

  // saveAssets replaces the whole table, so keep the previous rows of RWAs that failed this run.
  // Primary choice is per RWA, so merging new and previous rows can't create two primaries.
  // One query for all assets instead of one per failed RWA (CoinGecko down = up to 20 failures)
  const failedIds = new Set(failed.map((f) => f.id));
  const kept =
    failedIds.size === 0
      ? []
      : (await loadAssets(env.DB)).filter((a) => failedIds.has(a.rwaId));
  await saveAssets(env.DB, [...assets, ...kept]);

  if (failed.length > 0) {
    console.error(
      `discovery: ${failed.length} RWAs failed, kept ${kept.length} previous rows: ` +
        failed.map((f) => `${f.id}: ${f.error}`).join("; "),
    );
  }
  console.log(
    `discovery: saved ${assets.length} new + ${kept.length} kept assets`,
  );

  const purged = await deleteSnapshotsBefore(
    env.DB,
    nowSec() - SNAPSHOT_RETENTION_SEC,
  );
  console.log(`discovery: purged ${purged} snapshots`);
}

// Unexpected errors propagate so the invocation is recorded as failed in Workers logs
export async function runScheduled(cron: string, env: Bindings): Promise<void> {
  switch (cron) {
    case CRONS.poll:
      return runPoll(env);
    case CRONS.midsEven:
      return runMids(env, 0);
    case CRONS.midsOdd:
      return runMids(env, 1);
    case CRONS.discovery:
      return runDiscovery(env);
    default:
      throw new Error(`Unknown cron schedule "${cron}"`);
  }
}
