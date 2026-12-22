import { useQuery } from "@tanstack/react-query";
import { api } from "../services/api";
import type { Personal } from "../utils/personal";
export function usePersonal() {
  return useQuery({
    queryKey: ["personal"],
    queryFn: async ({ signal }) => (await api.get<Personal>("/financial/personal", { signal })).data,
  });
}
export function useSnapshots() {
  return useQuery({
    queryKey: ["snapshots"],
    refetchInterval: 3600000,
    queryFn: async ({ signal }) =>
      (
        await api.get<{ id: string; created_at: string; daily: string | null }[]>(
          "/financial/tools/snapshots",
          { signal },
        )
      ).data,
  });
}
