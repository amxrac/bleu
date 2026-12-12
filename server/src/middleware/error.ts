import type { ErrorHandler, NotFoundHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { CoinGeckoError } from "../clients/coingecko";
import { FinnhubError } from "../clients/finnhub";
import { JupiterError } from "../clients/jupiter";

export interface ApiError {
  error: { code: string; message: string };
}

const json = (code: string, message: string, status: ContentfulStatusCode) =>
  Response.json({ error: { code, message } } satisfies ApiError, { status });

export const onError: ErrorHandler = (err) => {
  if (err instanceof HTTPException) {
    if (err.status === 404) return json("not_found", err.message, 404);
    if (err.status >= 500) return json("unavailable", err.message, err.status);
    return json("request_error", err.message, err.status);
  }
  if (
    err instanceof CoinGeckoError ||
    err instanceof FinnhubError ||
    err instanceof JupiterError
  ) {
    console.error(err.message);
    if (err.status === 429)
      return json(
        "upstream_rate_limited",
        `${err.name}: rate limited, retry shortly`,
        503,
      );
    return json(
      "upstream_error",
      `${err.name}: upstream returned ${err.status}`,
      502,
    );
  }

  if (err.name === "TimeoutError") {
    console.error(err.message);
    return json("upstream_timeout", "An upstream service timed out", 504);
  }

  console.error(err);
  return json("internal_error", "Internal server error", 500);
};

export const notFound: NotFoundHandler = (c) =>
  json("not_found", `No route for ${c.req.method} ${c.req.path}`, 404);
