import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import {
  loadAsset,
  loadAssetsByRwa,
  loadLatestSnapshot,
  loadLatestSnapshots,
  loadPrimaryAssets,
  loadSnapshotHistory,
} from "../db/queries";
import type { Bindings } from "../env";
import { createCache } from "../lib/cache";
import { effectiveMultiplier } from "../services/assets";
import { checkDivergence } from "../services/divergence";
import { liveSnapshot } from "../services/live";
import { capturableSide } from "../services/premium";
import { getQuotes } from "../services/quotes";
import {
  TRADE_SIZES_USD,
  type Asset,
  type AssetDetail,
  type HistoryRange,
  type HistoryResponse,
  type QuoteResult,
  type QuotesResponse,
  type ScreenerRow,
  type Side,
  type Snapshot,
} from "../types";

const MINT_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const HISTORY_RANGE_SEC: Record<HistoryRange, number> = {
  "24h": 24 * 60 * 60,
  "7d": 7 * 24 * 60 * 60,
};
const DEFAULT_HISTORY_RANGE: HistoryRange = "24h";
const MAX_CUSTOM_SIZE_USD = 1_000_000;
const QUOTES_TTL_MS = 20_000;

const cachedQuotes = createCache<QuoteResult[]>(QUOTES_TTL_MS);

async function requireAsset(db: D1Database, mint: string): Promise<Asset> {
  if (!MINT_PATTERN.test(mint))
    throw new HTTPException(400, { message: `Invalid mint address "${mint}"` });
  const asset = await loadAsset(db, mint);
  if (!asset)
    throw new HTTPException(404, { message: `Asset ${mint} is not tracked` });
  return asset;
}

function parseRange(range: string | undefined): HistoryRange {
  if (range === undefined) return DEFAULT_HISTORY_RANGE;
  if (Object.hasOwn(HISTORY_RANGE_SEC, range)) return range as HistoryRange;
  throw new HTTPException(400, {
    message: `range must be one of: ${Object.keys(HISTORY_RANGE_SEC).join(", ")}`,
  });
}

function parseSide(side: string | undefined): Side | undefined {
  if (side === undefined || side === "buy" || side === "sell") return side;
  throw new HTTPException(400, { message: "side must be buy or sell" });
}

function parseSizeUsd(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const size = Number(value);
  if (!Number.isFinite(size) || size <= 0 || size > MAX_CUSTOM_SIZE_USD) {
    throw new HTTPException(400, {
      message: `sizeUsd must be a number above 0 and at most ${MAX_CUSTOM_SIZE_USD}`,
    });
  }
  return size;
}

async function resolveSnapshot(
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

const midRawPrice = (snapshot: Snapshot) =>
  snapshot.onchainPerShare * snapshot.multiplier;

export const assets = new Hono<{ Bindings: Bindings }>()
  .get("/", async (c) => {
    const [primaries, snapshots] = await Promise.all([
      loadPrimaryAssets(c.env.DB),
      loadLatestSnapshots(c.env.DB),
    ]);
    const snapshotByMint = new Map(snapshots.map((s) => [s.mint, s]));
    return c.json(
      primaries.map((asset): ScreenerRow => ({
        asset,
        snapshot: snapshotByMint.get(asset.mint) ?? null,
      })),
    );
  })

  .get("/:mint", async (c) => {
    const asset = await requireAsset(c.env.DB, c.req.param("mint"));
    const [{ snapshot, live, liveError }, siblings] = await Promise.all([
      resolveSnapshot(c.env, asset),
      loadAssetsByRwa(c.env.DB, asset.rwaId),
    ]);

    return c.json({
      asset,
      snapshot,
      live,
      liveError,
      divergence:
        snapshot && checkDivergence(snapshot.cgRawPrice, midRawPrice(snapshot)),
      alsoOn: siblings.filter((a) => a.mint !== asset.mint),
    } satisfies AssetDetail);
  })

  .get("/:mint/history", async (c) => {
    const range = parseRange(c.req.query("range"));
    const asset = await requireAsset(c.env.DB, c.req.param("mint"));
    const since = Math.floor(Date.now() / 1000) - HISTORY_RANGE_SEC[range];
    const points = await loadSnapshotHistory(c.env.DB, asset.mint, since);
    return c.json({
      mint: asset.mint,
      range,
      points,
    } satisfies HistoryResponse);
  })

  .get("/:mint/quotes", async (c) => {
    const requestedSide = parseSide(c.req.query("side"));
    const sizeUsd = parseSizeUsd(c.req.query("sizeUsd"));
    const asset = await requireAsset(c.env.DB, c.req.param("mint"));
    if (!asset.tradable || asset.decimals === null) {
      throw new HTTPException(409, {
        message: `Not tradable: ${asset.untradableReason ?? "unknown reason"}`,
      });
    }

    const { snapshot, live, liveError } = await resolveSnapshot(c.env, asset);
    if (!snapshot)
      throw new HTTPException(503, {
        message: `No mid price available: ${liveError}`,
      });

    const side = requestedSide ?? capturableSide(snapshot.gapBps);
    if (!side)
      throw new HTTPException(400, {
        message: "No gap to capture; pass side=buy or side=sell",
      });

    const sizes = sizeUsd === undefined ? TRADE_SIZES_USD : [sizeUsd];
    const mid = midRawPrice(snapshot);
    const token = {
      mint: asset.mint,
      decimals: asset.decimals,
      multiplier: effectiveMultiplier(asset, Math.floor(Date.now() / 1000)),
    };

    const quotes = await cachedQuotes(
      `${asset.mint}:${side}:${sizes.join(",")}`,
      () =>
        getQuotes(c.env.JUP_API_KEY, token, side, sizes, {
          rawTokenPrice: mid,
          onchainPerShare: mid / token.multiplier,
          referencePrice: snapshot.referencePrice,
        }),
    );

    return c.json({
      mint: asset.mint,
      side,
      snapshotTs: snapshot.ts,
      live,
      quotes,
      divergence: checkDivergence(snapshot.cgRawPrice, mid),
    } satisfies QuotesResponse);
  });
