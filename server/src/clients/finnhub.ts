import { chunk } from "../lib/chunk";
import type {
  FinnhubMarketHoliday,
  FinnhubMarketHolidayResponse,
  FinnhubMarketStatus,
  FinnhubQuote,
  ReferencePrice,
} from "../types";

const BASE_URL = "https://finnhub.io/api/v1";
const TIMEOUT_MS = 10_000;
const EXCHANGE = "US";
const QUOTE_CONCURRENCY = 5;

export class FinnhubError extends Error {
  readonly status: number;
  readonly path: string;

  constructor(status: number, path: string, message: string) {
    super(message);
    this.name = "FinnhubError";
    this.status = status;
    this.path = path;
  }
}

async function finnhubGet<T>(
  apiKey: string,
  path: string,
  params: Record<string, string>,
): Promise<T> {
  const url = new URL(`${BASE_URL}${path}`);
  for (const [key, value] of Object.entries(params))
    url.searchParams.set(key, value);

  const res = await fetch(url, {
    headers: { "X-Finnhub-Token": apiKey, accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new FinnhubError(
      res.status,
      path,
      `Finnhub ${res.status} on ${path}: ${body.slice(0, 200)}`,
    );
  }

  return (await res.json()) as T;
}

export async function getQuotes(
  apiKey: string,
  symbols: string[],
): Promise<{
  prices: Record<string, ReferencePrice | null>;
  failed: { symbol: string; error: string }[];
}> {
  const prices: Record<string, ReferencePrice | null> = {};
  const failed: { symbol: string; error: string }[] = [];

  for (const batch of chunk([...new Set(symbols)], QUOTE_CONCURRENCY)) {
    const results = await Promise.allSettled(
      batch.map((symbol) =>
        finnhubGet<FinnhubQuote>(apiKey, "/quote", { symbol }),
      ),
    );

    results.forEach((result, i) => {
      const symbol = batch[i];
      if (result.status === "rejected") {
        prices[symbol] = null;
        failed.push({ symbol, error: (result.reason as Error).message });
        return;
      }
      const quote = result.value;
      prices[symbol] =
        quote.c > 0 && quote.t > 0
          ? { symbol, price: quote.c, source: "finnhub", asOf: quote.t }
          : null;
    });
  }

  return { prices, failed };
}

export function getMarketStatus(apiKey: string): Promise<FinnhubMarketStatus> {
  return finnhubGet<FinnhubMarketStatus>(apiKey, "/stock/market-status", {
    exchange: EXCHANGE,
  });
}

export async function getMarketHolidays(
  apiKey: string,
): Promise<FinnhubMarketHoliday[]> {
  const res = await finnhubGet<FinnhubMarketHolidayResponse>(
    apiKey,
    "/stock/market-holiday",
    {
      exchange: EXCHANGE,
    },
  );
  return res.data;
}
