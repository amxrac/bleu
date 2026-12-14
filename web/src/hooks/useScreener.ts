import { useQuery } from "@tanstack/react-query";
import { api, toApiRequestError } from "../api";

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
