import { QueryClient } from "@tanstack/react-query";
import type { ReportParams } from "../utils/advancedReport";
import type { TransactionFilters } from "../types/models";

export function createFinancialClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30_000, gcTime: 300_000, retry: false, networkMode: "always" },
      mutations: { retry: false, networkMode: "always" },
    },
  });
}

export const keys = {
  advanced: (params: ReportParams) => ["advanced", params] as const,
  timeline: (period?: { month: number; year: number }) => ["timeline", period ?? "forecast"] as const,
  summary: (month: number, year: number) => ["summary", year, month] as const,
  transactions: (filters: TransactionFilters) => ["transactions", filters] as const,
  monthly: (month: number, year: number) => ["reports", year, month] as const,
  bill: (id: number, month: number, year: number) => ["reports", year, month, "bill", id] as const,
  annual: (year: number) => ["reports", year, "annual"] as const,
  transfers: (month: number, year: number) => ["transfers", year, month] as const,
  budgets: (month: number, year: number) => ["budgets", year, month] as const,
  recurrences: ["recurrences"],
  cards: ["cards"],
  goals: ["goals"],
  accounts: ["accounts"],
  categories: ["categories"],
  categoryOptions: ["categoryOptions"],
} as const;

const affected = {
  tools: ["tools", "suggestion"],
  transactions: ["categoryOptions", "tools", "suggestion", "advanced", "timeline", "transactions", "summary", "reports", "cards", "accounts", "recurrences", "budgets"],
  budgets: ["budgets"],
  transfers: ["advanced", "accounts", "transfers"],
  cards: ["advanced", "timeline", "cards", "transactions", "reports", "recurrences"],
  goals: ["goals"],
  categories: ["categories", "categoryOptions", "suggestion"],
  accounts: ["advanced", "timeline", "accounts", "summary", "transactions", "transfers"],
} as const;

export type FinancialChange = keyof typeof affected;

export async function refreshAfterChange(client: QueryClient, change: FinancialChange) {
  // A series can affect several months and every summary includes the current balance.
  const resources: readonly string[] = affected[change];
  const filters = { predicate: ({ queryKey }: { queryKey: readonly unknown[] }) =>
    queryKey[0] === "personal" || resources.includes(String(queryKey[0])) };
  // Also cancel initial reads started before the write, even when no data is cached.
  await client.cancelQueries(filters);
  // Never show an outdated balance when an inactive screen is reopened.
  client.removeQueries({ ...filters, type: "inactive" });
  await client.invalidateQueries(filters);
}
