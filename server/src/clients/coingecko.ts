import type {
  Asset,
  CgOnchainTokenPriceResponse,
  RwaAssetType,
  RwaDetail,
  RwaListItem,
  RwaMarket,
} from "../types";
import { chunk } from "../lib/chunk";

const BASE_URL = "https://pro-api.coingecko.com/api/v3";
const TIMEOUT_MS = 10_000;
const SOLANA_PLATFORM = "solana";
const MAX_ADDRESSES_PER_PRICE_CALL = 100;

export class CoinGeckoError extends Error {
  readonly status: number;
  readonly path: string;

  constructor(status: number, path: string, message: string) {
    super(message);
    this.name = "CoinGeckoError";
    this.status = status;
    this.path = path;
  }
}

async function cgGet<T>(
  apiKey: string,
  path: string,
  params?: Record<string, string>,
): Promise<T> {
  const url = new URL(`${BASE_URL}${path}`);
  if (params) {
    for (const [key, value] of Object.entries(params))
      url.searchParams.set(key, value);
  }

  const res = await fetch(url, {
    headers: { "x-cg-pro-api-key": apiKey, accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new CoinGeckoError(
      res.status,
      path,
      `CoinGecko ${res.status} on ${path}: ${body.slice(0, 200)}`,
    );
  }

  return (await res.json()) as T;
}

export function getRwaList(
  apiKey: string,
  assetType?: RwaAssetType,
): Promise<RwaListItem[]> {
  return cgGet<RwaListItem[]>(
    apiKey,
    "/rwas/list",
    assetType ? { asset_type: assetType } : undefined,
  );
}

export function getRwaMarkets(
  apiKey: string,
  ids: string[],
): Promise<RwaMarket[]> {
  return cgGet<RwaMarket[]>(apiKey, "/rwas/markets", { ids: ids.join(",") });
}

export function getRwaDetail(apiKey: string, id: string): Promise<RwaDetail> {
  return cgGet<RwaDetail>(apiKey, `/rwas/${encodeURIComponent(id)}`, {
    tokens: "true",
  });
}

export function toSolanaAssets(detail: RwaDetail): Asset[] {
  const assets: Asset[] = [];
  for (const token of detail.tokens) {
    const mint = token.platforms[SOLANA_PLATFORM];
    if (!mint) continue;
    assets.push({
      mint,
      rwaId: detail.id,
      tokenId: token.id,
      name: token.name,
      tokenSymbol: token.symbol,
      referenceSymbol: detail.symbol.toUpperCase(),
      assetType: detail.asset_type,
      image: detail.image.large,
      issuer: token.issuer_details.name,
      issuerId: token.issuer_details.id,
      isPrimary: false,
      decimals: null,
      tradable: false,
      untradableReason: "decimals_unknown",
      multiplier: 1,
      pendingMultiplier: null,
      multiplierUpdatedAt: null,
    });
  }
  return assets;
}

export async function getRwaAssets(
  apiKey: string,
  rwaIds: string[],
): Promise<{ assets: Asset[]; failed: { id: string; error: string }[] }> {
  const byMint = new Map<string, Asset>();
  const failed: { id: string; error: string }[] = [];

  for (const id of rwaIds) {
    try {
      const detail = await getRwaDetail(apiKey, id);
      for (const asset of toSolanaAssets(detail)) {
        if (!byMint.has(asset.mint)) byMint.set(asset.mint, asset);
      }
    } catch (err) {
      failed.push({ id, error: (err as Error).message });
    }
  }

  return { assets: [...byMint.values()], failed };
}

export async function getSolanaTokenPrices(
  apiKey: string,
  mints: string[],
): Promise<Record<string, number | null>> {
  const result: Record<string, number | null> = {};

  for (const batch of chunk(
    [...new Set(mints)],
    MAX_ADDRESSES_PER_PRICE_CALL,
  )) {
    const res = await cgGet<CgOnchainTokenPriceResponse>(
      apiKey,
      `/onchain/simple/networks/solana/token_price/${batch.join(",")}`,
    );
    const prices = res.data.attributes.token_prices;

    for (const mint of batch) {
      const raw = prices[mint];
      const value = raw ? Number(raw) : NaN;
      result[mint] = value > 0 ? value : null;
    }
  }

  return result;
}
