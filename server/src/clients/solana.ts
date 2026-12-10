import { chunk } from "../lib/chunk";
import type {
  MintInfo,
  ParsedAccount,
  RpcResponse,
  ScaledUiAmountExtension,
} from "../types";

const TIMEOUT_MS = 10_000;
const MAX_ACCOUNTS_PER_CALL = 100;
const SCALED_UI_EXTENSION = "scaledUiAmountConfig";

async function getMultipleAccounts(
  rpcUrl: string,
  mints: string[],
): Promise<(ParsedAccount | null)[]> {
  const res = await fetch(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getMultipleAccounts",
      params: [mints, { encoding: "jsonParsed" }],
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Solana RPC ${res.status}: ${body.slice(0, 200)}`);
  }

  const body = (await res.json()) as RpcResponse<{
    value: (ParsedAccount | null)[];
  }>;
  if ("error" in body)
    throw new Error(
      `Solana RPC error ${body.error.code}: ${body.error.message}`,
    );
  return body.result.value;
}

function toMintInfo(
  account: ParsedAccount | null,
  nowSec: number,
): MintInfo | null {
  if (
    !account ||
    Array.isArray(account.data) ||
    account.data.parsed.type !== "mint"
  )
    return null;

  const { decimals, extensions } = account.data.parsed.info;
  const scaled = extensions?.find(
    (e) => e.extension === SCALED_UI_EXTENSION,
  ) as ScaledUiAmountExtension | undefined;

  if (!scaled)
    return {
      decimals,
      multiplier: 1,
      pendingMultiplier: null,
      pendingAt: null,
    };

  const current = Number(scaled.state.multiplier);
  const next = Number(scaled.state.newMultiplier);
  const effectiveAt = scaled.state.newMultiplierEffectiveTimestamp;

  if (nowSec >= effectiveAt) {
    return next > 0
      ? { decimals, multiplier: next, pendingMultiplier: null, pendingAt: null }
      : null;
  }
  return current > 0
    ? {
        decimals,
        multiplier: current,
        pendingMultiplier: next,
        pendingAt: effectiveAt,
      }
    : null;
}

export async function getMintInfos(
  rpcUrl: string,
  mints: string[],
): Promise<Record<string, MintInfo | null>> {
  const result: Record<string, MintInfo | null> = {};
  const nowSec = Date.now() / 1000;

  for (const batch of chunk([...new Set(mints)], MAX_ACCOUNTS_PER_CALL)) {
    const accounts = await getMultipleAccounts(rpcUrl, batch);
    batch.forEach((mint, i) => {
      result[mint] = toMintInfo(accounts[i], nowSec);
    });
  }

  return result;
}
