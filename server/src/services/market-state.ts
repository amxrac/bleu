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
): Promise<{ state: MarketState | null; error: string | null }> {
  try {
    const status = await getMarketStatus(apiKey);
    const state = toMarketState(status);
    return {
      state,
      error:
        state === null ? `Unknown Finnhub session "${status.session}"` : null,
    };
  } catch (err) {
    return { state: null, error: (err as Error).message };
  }
}
