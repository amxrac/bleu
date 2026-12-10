import { getMarketStatus } from "../clients/finnhub";
import type { FinnhubMarketStatus, MarketState } from "../types";

export function toMarketState(status: FinnhubMarketStatus): MarketState | null {
  switch (status.session) {
    case "regular":
      return "open";
    case "pre-market":
    case "post-market":
      return "extended";
    case "overnight":
      return "overnight";
    case null:
      return "closed";
    default:
      return null;
  }
}

export async function getMarketState(
  apiKey: string,
): Promise<{ ok: true; state: MarketState } | { ok: false; message: string }> {
  const status = await getMarketStatus(apiKey).catch((err: Error) => err);
  if (status instanceof Error) return { ok: false, message: status.message };

  const state = toMarketState(status);
  if (state === null)
    return {
      ok: false,
      message: `Unknown Finnhub session "${status.session}"`,
    };
  return { ok: true, state };
}
