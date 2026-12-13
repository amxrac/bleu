import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { validator } from "hono/validator";
import {
  loadAssetsByRwa,
  loadLatestSnapshots,
  loadPrimaryAssets,
  loadSnapshotHistory,
} from "../db/queries";
import type { Bindings } from "../env";
import { createCache } from "../lib/cache";
import { effectiveMultiplier } from "../services/assets";
import { checkDivergence } from "../services/divergence";
import { midRawPrice, resolveSnapshot } from "../services/live";
import { capturableSide } from "../services/premium";
import { getQuotes } from "../services/quotes";
import {
  TRADE_SIZES_USD,
  type AssetDetail,
  type HistoryRange,
  type HistoryResponse,
  type QuoteResult,
  type QuotesResponse,
  type ScreenerRow,
  type Side,
} from "../types";
import {
  checkSide,
  checkSizeUsd,
  requireAsset,
  requireTradable,
} from "./params";

const HISTORY_RANGE_SEC: Record<HistoryRange, number> = {
  "24h": 24 * 60 * 60,
  "7d": 7 * 24 * 60 * 60,
};
const DEFAULT_HISTORY_RANGE: HistoryRange = "24h";
const QUOTES_TTL_MS = 20_000;

const cachedQuotes = createCache<QuoteResult[]>(QUOTES_TTL_MS);

const historyQuery = validator(
  "query",
  (query: { range?: string }): { range?: HistoryRange } => {
    const { range } = query;
    if (range === undefined || Object.hasOwn(HISTORY_RANGE_SEC, range))
      return { range: range as HistoryRange };
    throw new HTTPException(400, {
      message: `range must be one of: ${Object.keys(HISTORY_RANGE_SEC).join(", ")}`,
    });
  },
);

const quotesQuery = validator(
  "query",
  (query: {
    side?: string;
    sizeUsd?: string;
  }): { side?: Side; sizeUsd?: number } => ({
    side: query.side === undefined ? undefined : checkSide(query.side),
    sizeUsd:
      query.sizeUsd === undefined
        ? undefined
        : checkSizeUsd(Number(query.sizeUsd)),
  }),
);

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

  .get("/:mint/history", historyQuery, async (c) => {
    const range = c.req.valid("query").range ?? DEFAULT_HISTORY_RANGE;
    const asset = await requireAsset(c.env.DB, c.req.param("mint"));
    const since = Math.floor(Date.now() / 1000) - HISTORY_RANGE_SEC[range];
    const points = await loadSnapshotHistory(c.env.DB, asset.mint, since);
    return c.json({
      mint: asset.mint,
      range,
      points,
    } satisfies HistoryResponse);
  })

  .get("/:mint/quotes", quotesQuery, async (c) => {
    const { side: requestedSide, sizeUsd } = c.req.valid("query");
    const asset = await requireAsset(c.env.DB, c.req.param("mint"));
    const decimals = requireTradable(asset);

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
      decimals,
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
