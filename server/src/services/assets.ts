import { getRwaAssets } from "../clients/coingecko";
import { getMintInfos } from "../clients/solana";
import type { Asset } from "../types";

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

  return { assets: enriched, failed };
}

export function effectiveMultiplier(asset: Asset, nowSec: number): number {
  const pending = asset.pendingMultiplier;
  return pending && nowSec >= pending.effectiveAt
    ? pending.value
    : asset.multiplier;
}
