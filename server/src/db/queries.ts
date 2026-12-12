import type {
  Asset,
  MarketState,
  ReferencePrice,
  RwaAssetType,
  Snapshot,
  UntradableReason,
  QuoteFailureReason,
} from "../types";

interface AssetRow {
  mint: string;
  rwa_id: string;
  token_id: string;
  name: string;
  token_symbol: string;
  reference_symbol: string;
  asset_type: RwaAssetType;
  image: string;
  issuer: string;
  issuer_id: string;
  is_primary: 0 | 1;
  decimals: number | null;
  tradable: 0 | 1;
  untradable_reason: UntradableReason | null;
  multiplier: number;
  pending_multiplier: number | null;
  pending_effective_at: number | null;
  multiplier_updated_at: number | null;
}

interface SnapshotRow {
  mint: string;
  ts: number;
  rwa_id: string;
  reference_price: number | null;
  reference_source: Snapshot["referenceSource"];
  reference_as_of: number | null;
  gap_bps: number | null;
  gap_kind: Snapshot["gapKind"];
  market_state: MarketState | null;
  liquidity_usd: number | null;
  onchain_per_share: number;
  multiplier: number;
  cg_raw_price: number | null;
  exit_bps: number | null;
  exit_failure: QuoteFailureReason | null;
}

const SNAPSHOT_COLUMNS =
  "mint, ts, rwa_id, reference_price, reference_source, reference_as_of, gap_bps, gap_kind, " +
  "market_state, liquidity_usd, onchain_per_share, multiplier, cg_raw_price, exit_bps, exit_failure";

function toAsset(row: AssetRow): Asset {
  const pendingMultiplier =
    row.pending_multiplier === null || row.pending_effective_at === null
      ? null
      : {
          value: row.pending_multiplier,
          effectiveAt: row.pending_effective_at,
        };

  return {
    mint: row.mint,
    rwaId: row.rwa_id,
    tokenId: row.token_id,
    name: row.name,
    tokenSymbol: row.token_symbol,
    referenceSymbol: row.reference_symbol,
    assetType: row.asset_type,
    image: row.image,
    issuer: row.issuer,
    issuerId: row.issuer_id,
    isPrimary: row.is_primary === 1,
    decimals: row.decimals,
    tradable: row.tradable === 1,
    untradableReason: row.untradable_reason ?? undefined,
    multiplier: row.multiplier,
    pendingMultiplier,
    multiplierUpdatedAt: row.multiplier_updated_at,
  };
}

function toSnapshot(row: SnapshotRow): Snapshot {
  return {
    mint: row.mint,
    ts: row.ts,
    rwaId: row.rwa_id,
    referencePrice: row.reference_price,
    referenceSource: row.reference_source,
    referenceAsOf: row.reference_as_of,
    gapBps: row.gap_bps,
    gapKind: row.gap_kind,
    marketState: row.market_state,
    liquidityUsd: row.liquidity_usd,
    onchainPerShare: row.onchain_per_share,
    multiplier: row.multiplier,
    cgRawPrice: row.cg_raw_price,
    exitBps: row.exit_bps,
    exitFailure: row.exit_failure,
  };
}

function snapshotValues(s: Snapshot) {
  return [
    s.mint,
    s.ts,
    s.rwaId,
    s.referencePrice,
    s.referenceSource,
    s.referenceAsOf,
    s.gapBps,
    s.gapKind,
    s.marketState,
    s.liquidityUsd,
    s.onchainPerShare,
    s.multiplier,
    s.cgRawPrice,
    s.exitBps,
    s.exitFailure,
  ];
}

export async function saveAssets(
  db: D1Database,
  assets: Asset[],
): Promise<void> {
  const insert = db.prepare(
    `INSERT INTO assets (mint, rwa_id, token_id, name, token_symbol, reference_symbol, asset_type, image,
       issuer, issuer_id, is_primary, decimals, tradable, untradable_reason, multiplier, pending_multiplier,
       pending_effective_at, multiplier_updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  await db.batch([
    db.prepare("DELETE FROM assets"),
    ...assets.map((a) =>
      insert.bind(
        a.mint,
        a.rwaId,
        a.tokenId,
        a.name,
        a.tokenSymbol,
        a.referenceSymbol,
        a.assetType,
        a.image,
        a.issuer,
        a.issuerId,
        a.isPrimary ? 1 : 0,
        a.decimals,
        a.tradable ? 1 : 0,
        a.untradableReason ?? null,
        a.multiplier,
        a.pendingMultiplier?.value ?? null,
        a.pendingMultiplier?.effectiveAt ?? null,
        a.multiplierUpdatedAt,
      ),
    ),
  ]);
}

export async function loadPrimaryAssets(db: D1Database): Promise<Asset[]> {
  const { results } = await db
    .prepare("SELECT * FROM assets WHERE is_primary = 1 ORDER BY mint")
    .all<AssetRow>();
  return results.map(toAsset);
}

export async function loadAsset(
  db: D1Database,
  mint: string,
): Promise<Asset | null> {
  const row = await db
    .prepare("SELECT * FROM assets WHERE mint = ?")
    .bind(mint)
    .first<AssetRow>();
  return row ? toAsset(row) : null;
}

export async function loadAssets(db: D1Database): Promise<Asset[]> {
  const { results } = await db
    .prepare("SELECT * FROM assets ORDER BY mint")
    .all<AssetRow>();
  return results.map(toAsset);
}

export async function saveReferencePrices(
  db: D1Database,
  prices: ReferencePrice[],
  fetchedAt: number,
): Promise<void> {
  if (prices.length === 0) return;
  const upsert = db.prepare(
    `INSERT INTO reference_prices (symbol, price, source, as_of, fetched_at) VALUES (?, ?, 'finnhub', ?, ?)
     ON CONFLICT (symbol) DO UPDATE SET
       price = excluded.price, source = excluded.source, as_of = excluded.as_of, fetched_at = excluded.fetched_at`,
  );
  await db.batch(
    prices.map((p) => upsert.bind(p.symbol, p.price, p.asOf, fetchedAt)),
  );
}

export async function markReferencesCached(
  db: D1Database,
  symbols: string[],
): Promise<void> {
  if (symbols.length === 0) return;
  const update = db.prepare(
    "UPDATE reference_prices SET source = 'cache' WHERE symbol = ?",
  );
  await db.batch(symbols.map((symbol) => update.bind(symbol)));
}

export async function loadReferencePrices(
  db: D1Database,
): Promise<Record<string, ReferencePrice>> {
  const { results } = await db
    .prepare("SELECT symbol, price, source, as_of FROM reference_prices")
    .all<{
      symbol: string;
      price: number;
      source: ReferencePrice["source"];
      as_of: number;
    }>();
  return Object.fromEntries(
    results.map((r) => [
      r.symbol,
      { symbol: r.symbol, price: r.price, source: r.source, asOf: r.as_of },
    ]),
  );
}

export async function saveCgPrices(
  db: D1Database,
  prices: Record<string, number | null>,
  fetchedAt: number,
): Promise<void> {
  const entries = Object.entries(prices);
  if (entries.length === 0) return;
  const upsert = db.prepare(
    `INSERT INTO cg_prices (mint, price, fetched_at) VALUES (?, ?, ?)
     ON CONFLICT (mint) DO UPDATE SET price = excluded.price, fetched_at = excluded.fetched_at`,
  );
  await db.batch(
    entries.map(([mint, price]) => upsert.bind(mint, price, fetchedAt)),
  );
}

export async function loadCgPrices(
  db: D1Database,
): Promise<Record<string, number | null>> {
  const { results } = await db
    .prepare("SELECT mint, price FROM cg_prices")
    .all<{ mint: string; price: number | null }>();
  return Object.fromEntries(results.map((r) => [r.mint, r.price]));
}

export async function saveMarketState(
  db: D1Database,
  state: MarketState | null,
  fetchedAt: number,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO market_status (id, state, fetched_at) VALUES (1, ?, ?)
       ON CONFLICT (id) DO UPDATE SET state = excluded.state, fetched_at = excluded.fetched_at`,
    )
    .bind(state, fetchedAt)
    .run();
}

export async function loadMarketState(
  db: D1Database,
): Promise<MarketState | null> {
  const row = await db
    .prepare("SELECT state FROM market_status WHERE id = 1")
    .first<{ state: MarketState | null }>();
  return row?.state ?? null;
}

export async function saveSnapshots(
  db: D1Database,
  snapshots: Snapshot[],
): Promise<void> {
  if (snapshots.length === 0) return;
  const placeholders = SNAPSHOT_COLUMNS.split(",")
    .map(() => "?")
    .join(", ");
  const insertHistory = db.prepare(
    `INSERT INTO snapshots (${SNAPSHOT_COLUMNS}) VALUES (${placeholders})`,
  );
  const upsertLatest = db.prepare(
    `INSERT OR REPLACE INTO latest_snapshots (${SNAPSHOT_COLUMNS}) VALUES (${placeholders})`,
  );

  await db.batch(
    snapshots.flatMap((s) => [
      insertHistory.bind(...snapshotValues(s)),
      upsertLatest.bind(...snapshotValues(s)),
    ]),
  );
}

export async function loadLatestSnapshots(db: D1Database): Promise<Snapshot[]> {
  const { results } = await db
    .prepare(`SELECT ${SNAPSHOT_COLUMNS} FROM latest_snapshots`)
    .all<SnapshotRow>();
  return results.map(toSnapshot);
}

export async function loadLatestSnapshot(
  db: D1Database,
  mint: string,
): Promise<Snapshot | null> {
  const row = await db
    .prepare(`SELECT ${SNAPSHOT_COLUMNS} FROM latest_snapshots WHERE mint = ?`)
    .bind(mint)
    .first<SnapshotRow>();
  return row ? toSnapshot(row) : null;
}

export async function loadSnapshotHistory(
  db: D1Database,
  mint: string,
  sinceTs: number,
): Promise<Snapshot[]> {
  const { results } = await db
    .prepare(
      `SELECT ${SNAPSHOT_COLUMNS} FROM snapshots WHERE mint = ? AND ts >= ? ORDER BY ts`,
    )
    .bind(mint, sinceTs)
    .all<SnapshotRow>();
  return results.map(toSnapshot);
}

export async function loadAssetsByRwa(
  db: D1Database,
  rwaId: string,
): Promise<Asset[]> {
  const { results } = await db
    .prepare(
      "SELECT * FROM assets WHERE rwa_id = ? ORDER BY is_primary DESC, issuer",
    )
    .bind(rwaId)
    .all<AssetRow>();
  return results.map(toAsset);
}

export async function deleteSnapshotsBefore(
  db: D1Database,
  ts: number,
): Promise<number> {
  const result = await db
    .prepare("DELETE FROM snapshots WHERE ts < ?")
    .bind(ts)
    .run();
  return result.meta.changes;
}

export async function loadHealth(
  db: D1Database,
): Promise<{
  assets: number;
  lastPollAt: number | null;
  lastSnapshotAt: number | null;
}> {
  const row = await db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM assets) AS assets,
         (SELECT fetched_at FROM market_status WHERE id = 1) AS last_poll_at,
         (SELECT MAX(ts) FROM latest_snapshots) AS last_snapshot_at`,
    )
    .first<{
      assets: number;
      last_poll_at: number | null;
      last_snapshot_at: number | null;
    }>();
  const { assets, last_poll_at, last_snapshot_at } = row!;
  return { assets, lastPollAt: last_poll_at, lastSnapshotAt: last_snapshot_at };
}
