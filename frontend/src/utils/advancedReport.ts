import { cycleDates, expenseCycleDay, periodForDate, shortDate } from "./financialCycle.ts";
import { formatCurrency, formatDate, toCents } from "./formatters.ts";
import { MONTH_SHORT_NAMES } from "../constants/designSystem.ts";

export type Mode = "month" | "year" | "custom";
export type Period = "primary" | "comparison";
export type Range = { start: string; end: string };
export type ReportParams = Range & {
  compareStart: string; compareEnd: string;
  basis?: "date" | "budget";
  scope: "realized" | "all"; account?: string; card?: string;
};
export type ReportData = {
  today: string;
  cards: string[];
  opening: Record<Period, number>;
  changes: { period: Period; date: string; net: number }[];
  flows: { period: Period; date: string; category: string; account_id: string | null; account: string | null;
    card: string | null; type: "income" | "expense"; amount: number }[];
  largest: { date: string; description: string; category: string; account: string | null;
    card: string | null; amount: number; realized: boolean }[];
};

export function presetRange(value: string, cycleDay: number): Range {
  const [year, month] = value.split("-").map(Number);
  const day = expenseCycleDay(cycleDay);
  const first = cycleDates(month || 1, year, day);
  const last = month ? first : cycleDates(12, year, day);
  return { start: first[0], end: last[last.length - 1] };
}

export const money = (cents: number | null) => cents === null ? "—" : formatCurrency(cents / 100);
export const percent = (rate: number | null) => rate === null ? "—" : rate.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%";
export const rangeLabel = (r: Range) => formatDate(r.start) + " a " + formatDate(r.end);
export const comparisonRange = (params: ReportParams) => ({ start: params.compareStart, end: params.compareEnd });

const totals = () => ({ income: 0, expense: 0 });
export type Totals = ReturnType<typeof totals>;
export const saved = (t: Totals) => t.income - t.expense;
export const savingsRate = (t: Totals) => t.income ? 100 * saved(t) / t.income : null;
export const signedMoney = (cents: number) => (cents > 0 ? "+" : "") + money(cents);
export function rateChange(a: Totals, b: Totals) {
  const one = savingsRate(a), two = savingsRate(b);
  if (one === null || two === null) return "—";
  return (one - two).toLocaleString("pt-BR", { maximumFractionDigits: 1, signDisplay: "exceptZero" }) + " p.p.";
}
type Breakdown = { name: string; primary: Totals; comparison: Totals };
export type Bucket = Totals & { label: string; start: string; end: string; wealth: number | null;
  categories: Map<string, number> };

function buckets(range: Range, mode: Mode, cycleDay: number): Bucket[] {
  const result: Bucket[] = [];
  let first = range.start;
  while (first <= range.end) {
    const { month, year } = periodForDate(first, mode === "custom" ? 1 : cycleDay);
    const days = mode === "month" ? [first] : cycleDates(month, year, mode === "custom" ? 1 : cycleDay);
    const last = days[days.length - 1];
    const end = last > range.end ? range.end : last;
    const label = mode === "month" ? shortDate(first) : MONTH_SHORT_NAMES[month - 1] + "/" + year;
    result.push({ label, start: first, end, ...totals(), wealth: null, categories: new Map() });
    if (end === range.end) break;
    const next = new Date(end);
    next.setUTCDate(next.getUTCDate() + 1);
    first = next.toISOString().slice(0, 10);
  }
  return result;
}

export function buildReport(data: ReportData, params: ReportParams, mode: Mode, cycleDay: number) {
  const accounts = new Map<string, Breakdown>();
  const cards = new Map<string, Breakdown>();
  const categories = new Map<string, Breakdown>();
  function group(map: Map<string, Breakdown>, key: string, name: string, period: Period) {
    let row = map.get(key);
    if (!row) {
      row = { name, primary: totals(), comparison: totals() };
      map.set(key, row);
    }
    return row[period];
  }
  function series(period: Period, range: Range) {
    const points = buckets(range, mode, expenseCycleDay(cycleDay));
    const total = totals();
    let index = 0;
    // Both series arrive in date order, even when the periods overlap.
    for (const entry of data.flows) {
      if (entry.period !== period) continue;
      while (points[index].end < entry.date) index++;
      const point = points[index];
      const amount = toCents(entry.amount);
      point[entry.type] += amount;
      total[entry.type] += amount;
      group(accounts, entry.account_id ?? "", entry.account ?? "Sem conta", period)[entry.type] += amount;
      if (entry.type === "expense") {
        group(cards, entry.card ?? "", entry.card ?? "Sem cartão", period).expense += amount;
        group(categories, entry.category, entry.category, period).expense += amount;
        point.categories.set(entry.category, (point.categories.get(entry.category) ?? 0) + amount);
      }
    }
    const changes = data.changes.filter(c => c.period === period);
    let balance = toCents(data.opening[period]);
    let change = 0;
    for (const point of points) {
      if (point.start > data.today) break;
      while (change < changes.length && changes[change].date <= point.end) {
        balance += toCents(changes[change++].net);
      }
      point.wealth = balance;
    }
    return { points, total, range, closing: range.start <= data.today ? balance : null };
  }
  const primary = series("primary", params);
  const comparison = series("comparison", comparisonRange(params));
  const sorted = (map: Map<string, Breakdown>) => [...map.values()].sort((a, b) =>
    b.primary.expense - a.primary.expense || b.primary.income - a.primary.income || a.name.localeCompare(b.name));
  return { primary, comparison, categories: sorted(categories), accounts: sorted(accounts), cards: sorted(cards),
    largest: data.largest, today: data.today, mode, params };
}

export type Report = ReturnType<typeof buildReport>;
