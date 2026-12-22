import type { CardItem } from "../types/models";
import { toCents } from "./formatters.ts";

type CardReportRow = {
  card: string;
  total: number | string;
  unpaid_total: number | string;
};

// Use the complete monthly aggregates, independent of transaction pagination.
export function cardReport(rows: CardReportRow[] = []) {
  return {
    total: Object.fromEntries(rows.map(row => [row.card, Number(row.total)])),
    pending: Object.fromEntries(rows.map(row => [row.card, Number(row.unpaid_total)])),
  };
}

export function cardLimits(card: Pick<CardItem, "credit_limit" | "used_limit" | "temporary_limit">) {
  const limit = toCents(card.temporary_limit??card.credit_limit);
  const used = toCents(card.used_limit ?? 0);
  return {
    limit: limit / 100,
    used: used / 100,
    available: (limit - used) / 100,
    usagePercentage: limit > 0 ? Math.round(used * 100 / limit) : 0,
    isOverLimit: limit > 0 && used > limit,
  };
}
