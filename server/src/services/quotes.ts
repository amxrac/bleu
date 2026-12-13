import { getOrder, JupiterError } from "../clients/jupiter";
import { bpsChange } from "../lib/bps";
import { sleep } from "../lib/sleep";
import type {
  JupOrderRequest,
  JupOrderResponse,
  QuoteFailureReason,
  QuoteResult,
  Side,
} from "../types";

const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const USDC_DECIMALS = 6;
export const JUPITER_MIN_INTERVAL_MS = 1_000;
const MID_BUY_SIZE_USD = 1_000;

export interface QuoteToken {
  mint: string;
  decimals: number;
  multiplier: number;
}

export interface QuotePrices {
  rawTokenPrice: number;
  onchainPerShare: number | null;
  referencePrice: number | null;
}

type RoutedOrder =
  | { ok: true; order: JupOrderResponse; rawPrice: number }
  | { ok: false; reason: QuoteFailureReason; message: string };

export function orderAmount(
  token: QuoteToken,
  side: Side,
  sizeUsd: number,
  rawTokenPrice: number,
): string | null {
  if (side === "buy") return String(Math.round(sizeUsd * 10 ** USDC_DECIMALS));
  const tokenUnits = Math.floor(
    (sizeUsd / rawTokenPrice) * 10 ** token.decimals,
  );
  return tokenUnits > 0 ? String(tokenUnits) : null;
}

export function orderRequest(
  mint: string,
  side: Side,
  amount: string,
  taker?: string,
): JupOrderRequest {
  return side === "buy"
    ? { inputMint: USDC_MINT, outputMint: mint, amount, taker }
    : { inputMint: mint, outputMint: USDC_MINT, amount, taker };
}

export function rawPriceFromOrder(
  order: JupOrderResponse,
  side: Side,
  decimals: number,
): number {
  const usdcAmount = Number(side === "buy" ? order.inAmount : order.outAmount);
  const tokenAmount = Number(side === "buy" ? order.outAmount : order.inAmount);
  return usdcAmount / 10 ** USDC_DECIMALS / (tokenAmount / 10 ** decimals);
}

async function routeOrder(
  apiKey: string,
  token: QuoteToken,
  side: Side,
  amount: string,
): Promise<RoutedOrder> {
  const order = await getOrder(
    apiKey,
    orderRequest(token.mint, side, amount),
  ).catch((err: Error) => err);
  if (order instanceof JupiterError && order.status === 400) {
    return { ok: false, reason: "no_route", message: order.message };
  }
  if (order instanceof Error)
    return { ok: false, reason: "request_failed", message: order.message };

  if (order.errorCode !== undefined || order.outAmount === "0") {
    return {
      ok: false,
      reason: "no_route",
      message: order.errorMessage ?? `No route (errorCode ${order.errorCode})`,
    };
  }

  return {
    ok: true,
    order,
    rawPrice: rawPriceFromOrder(order, side, token.decimals),
  };
}

async function quoteAtSize(
  apiKey: string,
  token: QuoteToken,
  side: Side,
  sizeUsd: number,
  prices: QuotePrices,
): Promise<QuoteResult> {
  const amount = orderAmount(token, side, sizeUsd, prices.rawTokenPrice);
  if (amount === null)
    return {
      ok: false,
      sizeUsd,
      side,
      reason: "no_route",
      message: "Size rounds to zero tokens",
    };

  const routed = await routeOrder(apiKey, token, side, amount);
  if (!routed.ok)
    return {
      ok: false,
      sizeUsd,
      side,
      reason: routed.reason,
      message: routed.message,
    };

  const { order, rawPrice } = routed;
  const executablePrice = rawPrice / token.multiplier;
  const { onchainPerShare, referencePrice } = prices;

  return {
    ok: true,
    quote: {
      sizeUsd,
      side,
      executablePrice,
      realizedGapBps:
        referencePrice === null
          ? null
          : bpsChange(referencePrice, executablePrice),
      impactBps:
        onchainPerShare === null
          ? null
          : Math.abs(bpsChange(onchainPerShare, executablePrice)),
      feeBps: order.feeBps ?? null,
      slippageToleranceBps: order.slippageBps,
      minReceived: order.otherAmountThreshold,
      router: order.router,
      quotedAt: Math.floor(Date.now() / 1000),
      expireAt: order.expireAt ?? null,
      lastValidBlockHeight: order.lastValidBlockHeight ?? null,
    },
  };
}

export async function getQuotes(
  apiKey: string,
  token: QuoteToken,
  side: Side,
  sizesUsd: readonly number[],
  prices: QuotePrices,
): Promise<QuoteResult[]> {
  const results: QuoteResult[] = [];
  for (const [i, sizeUsd] of sizesUsd.entries()) {
    if (i > 0) await sleep(JUPITER_MIN_INTERVAL_MS);
    results.push(await quoteAtSize(apiKey, token, side, sizeUsd, prices));
  }
  return results;
}

export async function getMidPrice(
  apiKey: string,
  token: QuoteToken,
): Promise<{ ok: true; midRawPrice: number } | { ok: false; message: string }> {
  const sell = await routeOrder(
    apiKey,
    token,
    "sell",
    String(10 ** token.decimals),
  );
  if (!sell.ok) return { ok: false, message: `sell: ${sell.message}` };

  await sleep(JUPITER_MIN_INTERVAL_MS);
  const buy = await routeOrder(
    apiKey,
    token,
    "buy",
    String(MID_BUY_SIZE_USD * 10 ** USDC_DECIMALS),
  );
  if (!buy.ok) return { ok: false, message: `buy: ${buy.message}` };

  return { ok: true, midRawPrice: (sell.rawPrice + buy.rawPrice) / 2 };
}
