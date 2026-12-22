import type { CardItem } from "../types/models";
import { billForPurchase, recurringDate } from "./financialCycle.ts";
import { toCents } from "./formatters.ts";

export type Kind =
  | "salary"
  | "pix"
  | "debt"
  | "holiday"
  | "asset"
  | "investment"
  | "reserve"
  | "envelope"
  | "check"
  | "favorite"
  | "limit";
export type Item = {
  id: string;
  kind: Kind;
  name: string;
  amount: number;
  start_date: string;
  account_id: number | null;
  details: {
    count?: number;
    paid?: number;
    rate?: number;
    principal?: number;
    balance?: number;
    down?: number;
    destination?: number;
    end?: string;
    last?: number;
    card?: string;
    category?: string;
  };
};
export type Entry = {
  id: number;
  description: string;
  category: string;
  date: string;
  amount: number;
  is_paid: boolean;
  type: "income" | "expense";
  card: string | null;
  due: string | null;
  account_id: number | null;
  is_fixed: boolean;
  installments: number;
  installment_number: number;
  installment_group_id: string | null;
  allocation: { category: string; amount: number }[] | null;
  plan_kind?: string | null;
  plan_month: string | null;
  matched_batch: string | null;
  payment_group?: string | null;
};
export type Expected = {
  id: string;
  kind: "salary" | "pix";
  description: string;
  date: string;
  earliest: string;
  month: string;
  amount: number;
};
export type Personal = { items: Item[]; entries: Entry[]; today: string; expected: Expected[] };
export const sum = (list: { amount: number }[]) => list.reduce((v, t) => v + toCents(t.amount), 0);
export const cashDate = (t: Entry) => (!t.is_paid && t.due ? t.due : t.date);
export const monthAfter = (date: string, n: number) => recurringDate(date.slice(0, 7) + "-01", n, false);
export function computePlan(data: Personal, balance: number, pix: boolean, bySalary = false) {
  const { today, entries, expected, items } = data;
  const future = entries.filter((t) => t.type === "expense" && (!t.is_paid || t.date > today));
  const nextSalary = expected
    .filter((t) => t.kind === "salary" && t.date > today)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  const until = nextSalary?.date ?? monthAfter(today, 1);
  const days = Math.max(1, (Date.parse(until) - Date.parse(today)) / 86400000);
  const held = sum(items.filter((i) => i.kind === "envelope"));
  const free = toCents(balance) - sum(future.filter((t) => cashDate(t) < until)) - held;
  const paydays = [
    ...expected.filter((t) => t.kind === "salary").map((t) => t.date),
    ...entries
      .filter((t) => t.type === "income" && t.plan_month && t.plan_kind === "salary")
      .map((t) => t.date),
  ].sort();
  const start = paydays.findLastIndex((d) => d <= today);
  const useSalary = bySalary && start >= 0 && paydays.length >= start + 13;
  const months = Array.from({ length: 12 }, (_, i) => {
    const month = useSalary ? paydays[start + i] : monthAfter(today, i);
    const end = useSalary ? paydays[start + i + 1] : monthAfter(today, i + 1);
    const same = (s: string) => s >= month && s < end;
    const costs = entries.filter(
      (t) => t.type === "expense" && (same(cashDate(t)) || (!i && !t.is_paid && cashDate(t) < month)),
    );
    const income =
      sum(entries.filter((t) => t.type === "income" && same(t.date))) +
      sum(expected.filter((t) => same(t.date) && (pix || t.kind !== "pix")));
    const spent = sum(costs);
    return {
      month,
      end,
      spent,
      income,
      left: income - spent,
      installments: sum(costs.filter((t) => t.installments > 1)),
      bills: sum(costs.filter((t) => t.card)),
    };
  });
  const history = Array.from({ length: 6 }, (_, i) => {
    const month = monthAfter(today, -i - 1);
    const rows = entries.filter((t) => t.date.startsWith(month.slice(0, 7)));
    const income = sum(rows.filter((t) => t.type === "income"));
    const spent = sum(rows.filter((t) => t.type === "expense"));
    return { month, income, spent, saving: income ? (income - spent) / income : null };
  });
  return {
    useSalary,
    months,
    history,
    until,
    days,
    held,
    free,
    daily: Math.floor(free / days),
    week: Math.floor((free * Math.min(days, 7)) / days),
  };
}

export function simulate(price: number, down: number, n: number, rate: number, date: string, card?: CardItem) {
  const principal = toCents(price) - toCents(down);
  if (
    !Number.isInteger(n) ||
    n < 1 ||
    n > 60 ||
    principal < n ||
    down < 0 ||
    rate < 0 ||
    rate > 100 ||
    !date ||
    !Number.isFinite(Date.parse(date))
  )
    return null;
  const r = rate / 100;
  const total = r ? Math.round((principal * r) / (1 - (1 + r) ** -n)) * n : principal;
  if (!Number.isSafeInteger(total) || total < 1 || total > 999999999999) return null;
  const parts = Array.from({ length: n }, (_, i) => {
    const purchase = recurringDate(date, i, false);
    const due = card ? billForPurchase(card, purchase, Number(date.slice(-2))) : null;
    return { due: due ?? purchase, cents: Math.floor(total / n) + Number(i < total % n) };
  });
  return { parts, total, interest: total - principal };
}
