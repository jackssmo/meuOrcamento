import type { Budget, BudgetOverview } from "../types/models";
import { toCents } from "./formatters.ts";

export function budgetProgress(item: Pick<Budget, "amount" | "carried_amount" | "spent_amount">) {
  const limit = toCents(item.amount) + toCents(item.carried_amount);
  const spent = toCents(item.spent_amount);
  const level = spent > limit ? "over" : spent === 0 ? "ok"
    : spent === limit ? "full" : spent * 5 >= limit * 4 ? "warning" : "ok";
  const raw = limit ? spent * 100 / limit : 0;
  // Do not round 79.99% or 99.99% into the next alert level.
  const percent = limit === 0 && spent ? null
    : level === "ok" ? Math.min(79, Math.round(raw))
    : level === "warning" ? Math.min(99, Math.round(raw))
    : Math.round(raw);
  return { limit: limit / 100, level, percent, width: percent === null ? 100 : Math.min(100, raw) } as const;
}

export function budgetTotals(data: BudgetOverview) {
  const total = (key: "amount" | "spent_amount" | "carried_amount" | "remaining_amount") =>
    data.budgets.reduce((sum, item) => sum + toCents(item[key]), 0) / 100;
  return {
    amount: total("amount"), carried_amount: total("carried_amount"),
    spent_amount: total("spent_amount"), remaining_amount: total("remaining_amount"),
    unplanned: data.unplanned.reduce((sum, item) => sum + toCents(item.spent_amount), 0) / 100,
  };
}

export function transferable(item: Budget) {
  return Math.max(0, Math.min(item.amount, item.remaining_amount));
}
