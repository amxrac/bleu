export type RwaAssetType = "stock" | "commodity";
export type UntradableReason = "decimals_unknown" | "no_price" | "no_route";

export interface RwaListItem {
  id: string;
  symbol: string;
  name: string;
  asset_type: RwaAssetType;
}

export interface TokenizedMarketData {
  current_price: number;
  market_cap: number;
  total_volume: number;
  price_change_percentage_24h: number;
  last_updated: string; // ISO timestamp
  sparkline_in_7d?: { price: number[] };
}

// GET /rwas/markets
export interface RwaMarket {
  id: string;
  symbol: string;
  name: string;
  asset_type: RwaAssetType;
  image: string;
  tokenized_market_data?: TokenizedMarketData;
}

export interface RwaToken {
  id: string;
  symbol: string;
  name: string;
  platforms: Record<string, string>;
  issuer_details: { id: string; name: string };
}

// GET /rwas/{id}?tokens=true
export interface RwaDetail {
  id: string;
  symbol: string;
  name: string;
  asset_type: RwaAssetType;
  image: { thumb: string; small: string; large: string };
  web_slug: string;
  tokens: RwaToken[];
  tokenized_market_data?: TokenizedMarketData;
  last_updated: string;
}

// GET /onchain/simple/networks/solana/token_price/{addresses}
export interface CgOnchainTokenPriceResponse {
  data: {
    id: string;
    type: "simple_token_price";
    attributes: {
      token_prices: Record<string, string | null>;
    };
  };
}

export interface FinnhubQuote {
  c: number;
  d: number | null;
  dp: number | null;
  h: number;
  l: number;
  o: number;
  pc: number;
  t: number;
}

// GET /api/v1/stock/market-status?exchange=US
export interface FinnhubMarketStatus {
  exchange: string;
  holiday: string | null;
  isOpen: boolean;
  session: string | null;
  t: number;
  timezone: string;
}

export interface FinnhubMarketHoliday {
  eventName: string;
  atDate: string;
  tradingHour: string;
  postMarket: string;
}

export interface FinnhubMarketHolidayResponse {
  data: FinnhubMarketHoliday[];
  exchange: string;
  timezone: string;
}

export type JupRouter = "metis" | "jupiterz" | "dflow" | "okx";

export interface JupOrderRequest {
  inputMint: string;
  outputMint: string;
  amount: string;
  taker?: string;
}

// GET https://api.jup.ag/swap/v2/order
export interface JupOrderResponse {
  mode: "ultra" | "manual";
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  inUsdValue?: number;
  outUsdValue?: number;
  priceImpact?: number;
  otherAmountThreshold: string;
  slippageBps: number;
  feeBps?: number;
  feeMint?: string;
  router: JupRouter;
  transaction: string | null;
  transactionVersion?: 0 | 1;
  lastValidBlockHeight?: string;
  requestId: string;
  gasless?: boolean;
  quoteId?: string;
  maker?: string;
  expireAt?: string;
  errorCode?: number;
  errorMessage?: string;
}

// POST https://api.jup.ag/swap/v2/execute req body
export interface JupExecuteRequest {
  signedTransaction: string;
  requestId: string;
  lastValidBlockHeight?: string;
}

// POST https://api.jup.ag/swap/v2/execute
export interface JupExecuteResponse {
  status: "Success" | "Failed";
  signature?: string;
  code: number;
  totalInputAmount?: string;
  totalOutputAmount?: string;
  inputAmountResult?: string;
  outputAmountResult?: string;
  slot?: string;
  error?: string;
}

export type Side = "buy" | "sell";

export const TRADE_SIZES_USD = [1_000, 10_000, 50_000] as const;
export const SCREENER_SIZE_USD = 10_000;

export type MarketState = "open" | "extended" | "closed" | "overnight";

export type GapKind = "premium" | "vs_extended" | "vs_last_close";

export type ReferenceSource = "finnhub" | "cache";

export interface ReferencePrice {
  symbol: string;
  price: number;
  source: ReferenceSource;
  asOf: number;
}

// One tracked asset = one Solana token of an RWA. keyed by mint
export interface Asset {
  mint: string;
  rwaId: string;
  tokenId: string;
  name: string;
  tokenSymbol: string;
  referenceSymbol: string;
  assetType: RwaAssetType;
  image: string;
  issuer: string;
  isPrimary: boolean;
  issuerId: string;
  decimals: number | null;
  tradable: boolean;
  untradableReason?: UntradableReason;
  multiplier: number;
  pendingMultiplier: PendingMultiplier | null;
  multiplierUpdatedAt: number | null;
}

// Stored by the cron job in D1 (one row per asset per run). keyed by mint; nullable reference
export interface Snapshot {
  mint: string;
  rwaId: string;
  ts: number;
  referencePrice: number | null;
  referenceSource: ReferenceSource | null;
  gapBps: number | null;
  gapKind: GapKind | null;
  marketState: MarketState | null;
  liquidityUsd: number | null;
  onchainPerShare: number;
  multiplier: number;
  referenceAsOf: number | null;
  cgRawPrice: number | null;
  exitBps: number | null;
  exitFailure: QuoteFailureReason | null;
}

// One Jupiter quote at a given size.
export interface QuoteAtSize {
  sizeUsd: number;
  side: Side;
  executablePrice: number; // USD per underlying share (multiplier applied)
  realizedGapBps: number | null;
  impactBps: number | null;
  feeBps: number | null;
  slippageToleranceBps: number;
  minReceived: string;
  router: JupRouter;
  quotedAt: number;
  expireAt: string | null;
  lastValidBlockHeight: string | null;
}

export type QuoteFailureReason = "no_route" | "request_failed";

export type QuoteResult =
  | { ok: true; quote: QuoteAtSize }
  | {
      ok: false;
      sizeUsd: number;
      side: Side;
      reason: QuoteFailureReason;
      message: string;
    };

// CoinGecko on-chain price vs live Jupiter quote. Computed per request
export interface DivergenceCheck {
  cgPrice: number;
  quotePrice: number;
  divergenceBps: number;
  thresholdBps: number;
  diverged: boolean;
}

export type RpcResponse<T> =
  { result: T } | { error: { code: number; message: string } };

// getMultipleAccounts (encoding: jsonParsed)
export interface ParsedAccount {
  data:
    | {
        parsed: {
          type: string;
          info: {
            decimals: number;
            extensions?: { extension: string; state: object }[];
          };
        };
      }
    | [string, string];
}

export interface ScaledUiAmountExtension {
  extension: "scaledUiAmountConfig";
  state: {
    multiplier: string;
    newMultiplier: string;
    newMultiplierEffectiveTimestamp: number;
  };
}

export interface MintInfo {
  decimals: number;
  multiplier: number;
  pendingMultiplier: PendingMultiplier | null;
}

export interface PendingMultiplier {
  value: number;
  effectiveAt: number;
}

export type HistoryRange = "24h" | "7d";

export interface ScreenerRow {
  asset: Asset;
  snapshot: Snapshot | null;
}

export interface AssetDetail {
  asset: Asset;
  snapshot: Snapshot | null;
  live: boolean;
  liveError: string | null;
  divergence: DivergenceCheck | null;
  alsoOn: Asset[];
}

export interface HistoryResponse {
  mint: string;
  range: HistoryRange;
  points: Snapshot[];
}

export interface QuotesResponse {
  mint: string;
  side: Side;
  snapshotTs: number;
  live: boolean;
  quotes: QuoteResult[];
  divergence: DivergenceCheck | null;
}

// POST /api/swap/order body
export interface SwapOrderRequest {
  mint: string;
  side: Side;
  sizeUsd: number;
  taker: string;
  seenPrice?: number;
}

export interface PriceDrift {
  seenPrice: number;
  newPrice: number;
  driftBps: number;
  thresholdBps: number;
  drifted: boolean;
}

export interface SwapOrderResponse {
  requestId: string;
  transaction: string;
  lastValidBlockHeight: string | null;
  expireAt: string | null;
  router: JupRouter;
  side: Side;
  inAmount: string;
  outAmount: string;
  minReceived: string;
  slippageToleranceBps: number;
  feeBps: number | null;
  executablePrice: number;
  quotedAt: number;
  drift: PriceDrift | null;
}
