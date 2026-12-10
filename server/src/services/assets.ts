import { getRwaAssets } from "../clients/coingecko";
import { getMintInfos } from "../clients/solana";
import type { Asset } from "../types";

const ISSUER_PRIORITY = ["xstocks-ecosystem", "ondo-tokenized-assets"];

function issuerRank(asset: Asset): number {
  const index = ISSUER_PRIORITY.indexOf(asset.issuerId);
  return index === -1 ? ISSUER_PRIORITY.length : index;
}

export function pickPrimary(assets: Asset[]): Asset[] {
  const bestByRwa = new Map<string, Asset>();
  for (const asset of assets) {
    if (!asset.tradable) continue;
    const best = bestByRwa.get(asset.rwaId);
    if (!best || issuerRank(asset) < issuerRank(best))
      bestByRwa.set(asset.rwaId, asset);
  }

  const primaryMints = new Set([...bestByRwa.values()].map((a) => a.mint));
  return assets.map((asset) => ({
    ...asset,
    isPrimary: primaryMints.has(asset.mint),
  }));
}

export async function discoverAssets(
  coingeckoApiKey: string,
  rpcUrl: string,
  rwaIds: string[],
): Promise<{ assets: Asset[]; failed: { id: string; error: string }[] }> {
  const { assets, failed } = await getRwaAssets(coingeckoApiKey, rwaIds);
  const mintInfos = await getMintInfos(
    rpcUrl,
    assets.map((a) => a.mint),
  );
  const fetchedAt = Math.floor(Date.now() / 1000);

  const enriched = assets.map((asset): Asset => {
    const info = mintInfos[asset.mint];
    if (!info) return asset;

    return {
      ...asset,
      decimals: info.decimals,
      multiplier: info.multiplier,
      pendingMultiplier: info.pendingMultiplier,
      multiplierUpdatedAt: fetchedAt,
      tradable: true, // decimals + multiplier known. price/route availability is checked live (poller, quotes)
      untradableReason: undefined,
    };
  });

  return { assets: pickPrimary(enriched), failed };
}

export function effectiveMultiplier(asset: Asset, nowSec: number): number {
  const pending = asset.pendingMultiplier;
  return pending && nowSec >= pending.effectiveAt
    ? pending.value
    : asset.multiplier;
}
