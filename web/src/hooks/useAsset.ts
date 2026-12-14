import { useQuery } from "@tanstack/react-query";
import type { HistoryRange, Side } from "@server/types";
import { api, toApiRequestError } from "../api";

const DETAIL_REFETCH_MS = 30_000;
const HISTORY_STALE_MS = 5 * 60_000;
const QUOTES_STALE_MS = 20_000;

export function useAssetDetail(mint: string) {
  return useQuery({
    queryKey: ["asset", mint],
    queryFn: async () => {
      const res = await api.api.assets[":mint"].$get({ param: { mint } });
      if (!res.ok) throw await toApiRequestError(res);
      return res.json();
    },
    refetchInterval: DETAIL_REFETCH_MS,
    staleTime: DETAIL_REFETCH_MS,
  });
}

export function useAssetHistory(
  mint: string,
  range: HistoryRange,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ["history", mint, range],
    queryFn: async () => {
      const res = await api.api.assets[":mint"].history.$get({
        param: { mint },
        query: { range },
      });
      if (!res.ok) throw await toApiRequestError(res);
      return res.json();
    },
    enabled,
    staleTime: HISTORY_STALE_MS,
  });
}

export function useQuotes(mint: string, side: Side, enabled: boolean) {
  return useQuery({
    queryKey: ["quotes", mint, side],
    queryFn: async () => {
      const res = await api.api.assets[":mint"].quotes.$get({
        param: { mint },
        query: { side },
      });
      if (!res.ok) throw await toApiRequestError(res);
      return res.json();
    },
    enabled,
    staleTime: QUOTES_STALE_MS,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export function useSizedQuote(
  mint: string,
  side: Side,
  sizeUsd: number,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ["quote", mint, side, sizeUsd],
    queryFn: async () => {
      const res = await api.api.assets[":mint"].quotes.$get({
        param: { mint },
        query: { side, sizeUsd },
      });
      if (!res.ok) throw await toApiRequestError(res);
      return res.json();
    },
    enabled,
    staleTime: QUOTES_STALE_MS,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}
