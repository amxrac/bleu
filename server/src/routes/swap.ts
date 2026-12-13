import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { validator } from "hono/validator";
import { executeOrder } from "../clients/jupiter";
import type { Bindings } from "../env";
import { effectiveMultiplier } from "../services/assets";
import { midRawPrice, resolveSnapshot } from "../services/live";
import { createSwapOrder, type SwapOrderFailureReason } from "../services/swap";
import { rateLimit } from "../middleware/rate-limit";
import type {
  JupExecuteRequest,
  JupExecuteResponse,
  SwapOrderRequest,
  SwapOrderResponse,
} from "../types";
import {
  checkAddress,
  checkSide,
  checkSizeUsd,
  requireAsset,
  requireJsonObject,
  requireTradable,
} from "./params";

const MAX_SIGNED_TX_BASE64_LENGTH = 1_644;
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

const ORDER_FAILURE_STATUS = {
  size_too_small: 422,
  not_buildable: 422,
  no_route: 409,
} as const satisfies Record<SwapOrderFailureReason, number>;

const MINUTE_MS = 60_000;
const ORDER_LIMIT_PER_MINUTE = 20;
const EXECUTE_LIMIT_PER_MINUTE = 10;

const orderBody = validator(
  "json",
  (body: SwapOrderRequest): SwapOrderRequest => {
    requireJsonObject(body);
    const { seenPrice } = body;
    if (
      seenPrice !== undefined &&
      !(
        typeof seenPrice === "number" &&
        Number.isFinite(seenPrice) &&
        seenPrice > 0
      )
    ) {
      throw new HTTPException(400, {
        message: "seenPrice must be a positive number when sent",
      });
    }
    return {
      mint: checkAddress(body.mint, "mint"),
      side: checkSide(body.side),
      sizeUsd: checkSizeUsd(body.sizeUsd),
      taker: checkAddress(body.taker, "taker"),
      seenPrice,
    };
  },
);

const executeBody = validator(
  "json",
  (body: JupExecuteRequest): JupExecuteRequest => {
    requireJsonObject(body);
    const { signedTransaction, requestId, lastValidBlockHeight } = body;
    if (
      typeof signedTransaction !== "string" ||
      signedTransaction.length > MAX_SIGNED_TX_BASE64_LENGTH ||
      !BASE64_PATTERN.test(signedTransaction)
    ) {
      throw new HTTPException(400, {
        message: "signedTransaction must be a base64 Solana transaction",
      });
    }
    if (typeof requestId !== "string" || requestId === "") {
      throw new HTTPException(400, {
        message: "requestId must be the requestId from /api/swap/order",
      });
    }
    if (
      lastValidBlockHeight !== undefined &&
      typeof lastValidBlockHeight !== "string"
    ) {
      throw new HTTPException(400, {
        message: "lastValidBlockHeight must be a string when sent",
      });
    }
    return { signedTransaction, requestId, lastValidBlockHeight };
  },
);

export const swap = new Hono<{ Bindings: Bindings }>()
  .post(
    "/order",
    rateLimit(ORDER_LIMIT_PER_MINUTE, MINUTE_MS),
    orderBody,
    async (c) => {
      const { mint, side, sizeUsd, taker, seenPrice } = c.req.valid("json");

      const asset = await requireAsset(c.env.DB, mint);
      const decimals = requireTradable(asset);
      const { snapshot, liveError } = await resolveSnapshot(c.env, asset);
      if (!snapshot)
        throw new HTTPException(503, {
          message: `No mid price available: ${liveError}`,
        });

      const token = {
        mint,
        decimals,
        multiplier: effectiveMultiplier(asset, Math.floor(Date.now() / 1000)),
      };
      const result = await createSwapOrder(
        c.env.JUP_API_KEY,
        token,
        side,
        sizeUsd,
        midRawPrice(snapshot),
        taker,
        seenPrice,
      );
      if (!result.ok)
        throw new HTTPException(ORDER_FAILURE_STATUS[result.reason], {
          message: result.message,
        });

      return c.json(result.order satisfies SwapOrderResponse);
    },
  )

  .post(
    "/execute",
    rateLimit(EXECUTE_LIMIT_PER_MINUTE, MINUTE_MS),
    executeBody,
    async (c) => {
      const result = await executeOrder(c.env.JUP_API_KEY, c.req.valid("json"));
      return c.json(result satisfies JupExecuteResponse);
    },
  );
