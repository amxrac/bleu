import { getOrder, JupiterError } from "../clients/jupiter";
import { bpsChange } from "../lib/bps";
import type { PriceDrift, Side, SwapOrderResponse } from "../types";
import {
  orderAmount,
  orderRequest,
  rawPriceFromOrder,
  type QuoteToken,
} from "./quotes";

const DRIFT_THRESHOLD_BPS = 50;

export type SwapOrderFailureReason =
  "size_too_small" | "no_route" | "not_buildable";

export type SwapOrderResult =
  | { ok: true; order: SwapOrderResponse }
  | { ok: false; reason: SwapOrderFailureReason; message: string };

function priceDrift(
  side: Side,
  seenPrice: number,
  newPrice: number,
): PriceDrift {
  const driftBps = bpsChange(seenPrice, newPrice);
  const adverseBps = side === "buy" ? driftBps : -driftBps;
  return {
    seenPrice,
    newPrice,
    driftBps,
    thresholdBps: DRIFT_THRESHOLD_BPS,
    drifted: adverseBps > DRIFT_THRESHOLD_BPS,
  };
}

export async function createSwapOrder(
  apiKey: string,
  token: QuoteToken,
  side: Side,
  sizeUsd: number,
  rawTokenPrice: number,
  taker: string,
  seenPrice: number | undefined,
): Promise<SwapOrderResult> {
  const amount = orderAmount(token, side, sizeUsd, rawTokenPrice);
  if (amount === null)
    return {
      ok: false,
      reason: "size_too_small",
      message: "Size rounds to zero tokens",
    };

  const order = await getOrder(
    apiKey,
    orderRequest(token.mint, side, amount, taker),
  ).catch((err: Error) => err);
  if (order instanceof JupiterError && order.status === 400) {
    console.warn(order.message);
    return {
      ok: false,
      reason: "no_route",
      message: "No route found for this size",
    };
  }
  if (order instanceof Error) throw order;

  if (!order.transaction) {
    return {
      ok: false,
      reason: "not_buildable",
      message:
        order.errorMessage ??
        `Transaction not buildable (errorCode ${order.errorCode})`,
    };
  }

  const executablePrice =
    rawPriceFromOrder(order, side, token.decimals) / token.multiplier;
  return {
    ok: true,
    order: {
      requestId: order.requestId,
      transaction: order.transaction,
      lastValidBlockHeight: order.lastValidBlockHeight ?? null,
      expireAt: order.expireAt ?? null,
      router: order.router,
      side,
      inAmount: order.inAmount,
      outAmount: order.outAmount,
      minReceived: order.otherAmountThreshold,
      slippageToleranceBps: order.slippageBps,
      feeBps: order.feeBps ?? null,
      executablePrice,
      quotedAt: Math.floor(Date.now() / 1000),
      drift:
        seenPrice === undefined
          ? null
          : priceDrift(side, seenPrice, executablePrice),
    },
  };
}
