import { useQuery } from "@tanstack/react-query";
import { useDebounce } from "./useDebounce";
import { api } from "../services/api";
import type { TransactionFilters, TransactionType } from "../types/models";

export type SavedFilters = Omit<TransactionFilters, "page" | "pageSize" | "month" | "year">;
export type ToolData = {
  batches: { id: string; filename: string; imported: number; created_at: string; undone_at: string | null }[];
  rules: { id: number; pattern: string; card?:string;min_amount?:number;max_amount?:number; kind: "both" | TransactionType; category: string }[];
  filters: { id: number; name: string; filters: SavedFilters }[];
  seen: string[];
};
export const sources = { file: "Arquivo", rule: "Regra", history: "Histórico", automatic: "Automática", fallback: "Sem sugestão", manual: "Manual" };
export type Suggestion = { category: string; source: keyof typeof sources };

export function useDataTools() {
  return useQuery({ queryKey: ["tools"], queryFn: async ({ signal }) =>
    (await api.get<ToolData>("/financial/tools", { signal })).data });
}

export function useSuggestion(description: string, type: TransactionType, enabled: boolean,amount?:number,card?:string) {
  const value = description.trim();
  const label = useDebounce(value, 420);
  const query = useQuery({
    queryKey: ["suggestion", type, label,amount,card], enabled: enabled && label === value && label.length >= 2 && label.length <= 255,
    queryFn: async ({ signal }) => (await api.post<Suggestion>("/financial/tools/suggest", { description: label, type,amount,card }, { signal })).data,
  });
  return enabled && label === value && query.data?.source !== "fallback" ? query.data : undefined;
}
