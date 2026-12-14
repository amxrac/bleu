import type { SwapOrderResponse } from "@server/types";

export function base64ToBytes(base64: string): Uint8Array {
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function expiresAtMs(value: string): number {
  if (/^\d+$/.test(value))
    return Number(value) < 1e12 ? Number(value) * 1000 : Number(value);
  return Date.parse(value);
}

const ORDER_MAX_AGE_MS = 30_000;

export function orderDeadline(order: SwapOrderResponse): {
  atMs: number;
  guaranteed: boolean;
} {
  if (order.router === "jupiterz" && order.expireAt !== null) {
    const atMs = expiresAtMs(order.expireAt);
    if (!Number.isNaN(atMs)) return { atMs, guaranteed: true };
  }
  return { atMs: order.quotedAt * 1000 + ORDER_MAX_AGE_MS, guaranteed: false };
}

const USDC_DECIMALS = 6;

export const usdcFromRaw = (raw: string) => Number(raw) / 10 ** USDC_DECIMALS;

export const sharesFromRaw = (
  raw: string,
  decimals: number,
  multiplier: number,
) => (Number(raw) / 10 ** decimals) * multiplier;

export const formatShares = (shares: number) =>
  shares.toLocaleString("en-US", {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });
