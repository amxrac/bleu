import { defineMiddleware } from "hono/handler";
import type { ApiError } from "./error";

export function rateLimit(limit: number, windowMs: number) {
  const windows = new Map<string, { start: number; count: number }>();

  return defineMiddleware(async (c, next) => {
    const now = Date.now();
    for (const [ip, window] of windows)
      if (now - window.start >= windowMs) windows.delete(ip);

    const ip = c.req.header("cf-connecting-ip") ?? "unknown";
    const window = windows.get(ip) ?? { start: now, count: 0 };
    window.count += 1;
    windows.set(ip, window);

    if (window.count > limit) {
      const retryAfterSec = Math.ceil((window.start + windowMs - now) / 1000);
      return c.json(
        {
          error: {
            code: "rate_limited",
            message: `Too many requests; retry in ${retryAfterSec} s`,
          },
        } satisfies ApiError,
        429,
        { "Retry-After": String(retryAfterSec) },
      );
    }
    await next();
  });
}
