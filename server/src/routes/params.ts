import { HTTPException } from "hono/http-exception";
import { loadAsset } from "../db/queries";
import type { Asset, Side } from "../types";

const MAX_SIZE_USD = 1_000_000;

export const SOLANA_ADDRESS_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export async function requireAsset(
  db: D1Database,
  mint: string,
): Promise<Asset> {
  if (!SOLANA_ADDRESS_PATTERN.test(mint))
    throw new HTTPException(400, { message: `Invalid mint address "${mint}"` });
  const asset = await loadAsset(db, mint);
  if (!asset)
    throw new HTTPException(404, { message: `Asset ${mint} is not tracked` });
  return asset;
}

export function requireTradable(asset: Asset): number {
  if (!asset.tradable || asset.decimals === null) {
    throw new HTTPException(409, {
      message: `Not tradable: ${asset.untradableReason ?? "unknown reason"}`,
    });
  }
  return asset.decimals;
}

export function checkSide(side: unknown): Side {
  if (side === "buy" || side === "sell") return side;
  throw new HTTPException(400, { message: "side must be buy or sell" });
}

export function checkSizeUsd(sizeUsd: unknown): number {
  if (
    typeof sizeUsd === "number" &&
    Number.isFinite(sizeUsd) &&
    sizeUsd > 0 &&
    sizeUsd <= MAX_SIZE_USD
  ) {
    return sizeUsd;
  }
  throw new HTTPException(400, {
    message: `sizeUsd must be a number above 0 and at most ${MAX_SIZE_USD}`,
  });
}

export function checkAddress(value: unknown, field: string): string {
  if (typeof value === "string" && SOLANA_ADDRESS_PATTERN.test(value))
    return value;
  throw new HTTPException(400, {
    message: `${field} must be a Solana address`,
  });
}

export function requireJsonObject(body: unknown): void {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new HTTPException(400, { message: "Body must be a JSON object" });
  }
}
