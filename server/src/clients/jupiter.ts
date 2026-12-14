import type {
  JupExecuteRequest,
  JupExecuteResponse,
  JupOrderRequest,
  JupOrderResponse,
} from "../types";

const BASE_URL = "https://api.jup.ag/swap/v2";
const ORDER_TIMEOUT_MS = 10_000;
const EXECUTE_TIMEOUT_MS = 30_000;

export class JupiterError extends Error {
  readonly status: number;
  readonly path: string;

  constructor(status: number, path: string, message: string) {
    super(message);
    this.name = "JupiterError";
    this.status = status;
    this.path = path;
  }
}

async function jupFetch<T>(
  apiKey: string,
  url: URL,
  timeoutMs: number,
  body?: object,
): Promise<T> {
  const res = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: {
      "x-api-key": apiKey,
      accept: "application/json",
      "content-type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new JupiterError(
      res.status,
      url.pathname,
      `Jupiter ${res.status} on ${url.pathname}: ${text.slice(0, 200)}`,
    );
  }

  return (await res.json()) as T;
}

export function getOrder(
  apiKey: string,
  request: JupOrderRequest,
): Promise<JupOrderResponse> {
  const url = new URL(`${BASE_URL}/order`);
  for (const [key, value] of Object.entries(request)) {
    if (value !== undefined) url.searchParams.set(key, value);
  }
  return jupFetch<JupOrderResponse>(apiKey, url, ORDER_TIMEOUT_MS);
}

export function executeOrder(
  apiKey: string,
  request: JupExecuteRequest,
): Promise<JupExecuteResponse> {
  return jupFetch<JupExecuteResponse>(
    apiKey,
    new URL(`${BASE_URL}/execute`),
    EXECUTE_TIMEOUT_MS,
    request,
  );
}
