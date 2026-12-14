import { useQuery } from "@tanstack/react-query";
import { api, toApiRequestError } from "../api";
import type { ScreenerRow, Snapshot } from "@server/types";

const REFETCH_MS = 60_000;

export function useScreener() {
  return useQuery({
    queryKey: ["assets"],
    queryFn: async () => {
      const res = await api.api.assets.$get();
      if (!res.ok) throw await toApiRequestError(res);
      return res.json();
    },
    refetchInterval: REFETCH_MS,
    staleTime: REFETCH_MS,
  });
}

export function newestSnapshot(rows: ScreenerRow[]): Snapshot | null {
  let newest: Snapshot | null = null;
  for (const { snapshot } of rows) {
    if (snapshot && (newest === null || snapshot.ts > newest.ts))
      newest = snapshot;
  }
  return newest;
}
