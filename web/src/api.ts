import { hc } from "hono/client";
import type { AppType } from "@server/index";
import type { ApiError } from "@server/middleware/error";

const apiUrl = import.meta.env.VITE_API_URL;
if (!apiUrl) {
  throw new Error(
    "VITE_API_URL is not set. Dev: add it to web/.env.development. Production: set it in the build environment.",
  );
}

export const api = hc<AppType>(apiUrl);

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string | null;
  readonly retryAfterSec: number | null;

  constructor(
    status: number,
    code: string | null,
    message: string,
    retryAfterSec: number | null,
  ) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
    this.retryAfterSec = retryAfterSec;
  }
}

export async function toApiRequestError(
  res: Pick<Response, "status" | "headers" | "json">,
): Promise<ApiRequestError> {
  const body = (await res.json().catch(() => null)) as ApiError | null;
  const retryAfter = res.headers.get("Retry-After");
  return new ApiRequestError(
    res.status,
    body?.error.code ?? null,
    body?.error.message ?? `HTTP ${res.status}`,
    retryAfter === null ? null : Number(retryAfter),
  );
}

export function describeApiError(error: Error): string {
  if (!(error instanceof ApiRequestError))
    return "Can't reach the server. Check your connection and try again.";
  if (error.status === 429) {
    return error.retryAfterSec === null
      ? "Too many requests. Try again shortly."
      : `Too many requests. Retry in ${error.retryAfterSec} s.`;
  }
  if (error.status >= 500) return "Service unavailable. Try again.";
  return error.message;
}
