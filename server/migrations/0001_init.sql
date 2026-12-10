CREATE TABLE assets (
  mint TEXT PRIMARY KEY,
  rwa_id TEXT NOT NULL,
  token_id TEXT NOT NULL,
  name TEXT NOT NULL,
  token_symbol TEXT NOT NULL,
  reference_symbol TEXT NOT NULL,
  asset_type TEXT NOT NULL CHECK (asset_type IN ('stock', 'commodity')),
  image TEXT NOT NULL,
  issuer TEXT NOT NULL,
  issuer_id TEXT NOT NULL,
  is_primary INTEGER NOT NULL CHECK (is_primary IN (0, 1)),
  decimals INTEGER,
  tradable INTEGER NOT NULL CHECK (tradable IN (0, 1)),
  untradable_reason TEXT CHECK (untradable_reason IN ('decimals_unknown', 'no_price', 'no_route')),
  multiplier REAL NOT NULL,
  pending_multiplier REAL,
  pending_effective_at INTEGER,
  multiplier_updated_at INTEGER,
  CHECK ((pending_multiplier IS NULL) = (pending_effective_at IS NULL))
) WITHOUT ROWID;

CREATE TABLE reference_prices (
  symbol TEXT PRIMARY KEY,
  price REAL NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('finnhub', 'cache')),
  as_of INTEGER NOT NULL,
  fetched_at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE TABLE cg_prices (
  mint TEXT PRIMARY KEY,
  price REAL,
  fetched_at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE TABLE market_status (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  state TEXT CHECK (state IN ('open', 'extended', 'closed', 'overnight')),
  fetched_at INTEGER NOT NULL
);

CREATE TABLE snapshots (
  mint TEXT NOT NULL,
  ts INTEGER NOT NULL,
  rwa_id TEXT NOT NULL,
  reference_price REAL,
  reference_source TEXT CHECK (reference_source IN ('finnhub', 'cache')),
  reference_as_of INTEGER,
  gap_bps REAL,
  gap_kind TEXT CHECK (gap_kind IN ('premium', 'vs_extended', 'vs_last_close')),
  market_state TEXT CHECK (market_state IN ('open', 'extended', 'closed', 'overnight')),
  liquidity_usd REAL,
  onchain_per_share REAL NOT NULL,
  multiplier REAL NOT NULL,
  cg_raw_price REAL,
  PRIMARY KEY (mint, ts)
) WITHOUT ROWID;

CREATE TABLE latest_snapshots (
  mint TEXT PRIMARY KEY,
  ts INTEGER NOT NULL,
  rwa_id TEXT NOT NULL,
  reference_price REAL,
  reference_source TEXT CHECK (reference_source IN ('finnhub', 'cache')),
  reference_as_of INTEGER,
  gap_bps REAL,
  gap_kind TEXT CHECK (gap_kind IN ('premium', 'vs_extended', 'vs_last_close')),
  market_state TEXT CHECK (market_state IN ('open', 'extended', 'closed', 'overnight')),
  liquidity_usd REAL,
  onchain_per_share REAL NOT NULL,
  multiplier REAL NOT NULL,
  cg_raw_price REAL
) WITHOUT ROWID;
