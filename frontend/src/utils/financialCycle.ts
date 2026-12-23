import type { CardItem, Frequency } from "../types/models";

type BillingDays = Pick<CardItem, "closing_day" | "due_day">;

export const LAST_WEEKDAY = 0;

// Match PostgreSQL budget_period. UTC keeps date-only arithmetic independent
// of the device's time zone. Today itself comes from financeToday in São Paulo.
function boundary(year: number, month: number, day: number) {
  const date = new Date(0);
  date.setUTCFullYear(year, month, 0);
  date.setUTCDate(Math.min(day, date.getUTCDate()));
  return date;
}

function cycleBoundary(year: number, month: number, day: number) {
  if (day !== LAST_WEEKDAY) return boundary(year, month, day);
  const date = boundary(year, month, 31);
  while (date.getUTCDay() === 0 || date.getUTCDay() === 6) {
    date.setUTCDate(date.getUTCDate() - 1);
  }
  return date;
}

// Match getMonthlyOccurrenceDate for the duration preview in the form.
export function recurringDate(iso: string, offset: number, income: boolean, frequency: Frequency = "monthly") {
  const first = new Date(iso);
  if (!Number.isFinite(first.getTime())) return "";
  if (frequency === "weekly" || frequency === "biweekly") {
    first.setUTCDate(first.getUTCDate() + offset * (frequency === "weekly" ? 7 : 14));
    return first.toISOString().slice(0, 10);
  }
  const year = first.getUTCFullYear();
  const month = first.getUTCMonth() + 1;
  const followWeekday = frequency === "monthly" && income && first.getTime() === cycleBoundary(year, month, LAST_WEEKDAY).getTime();
  return cycleBoundary(year, month + offset * (frequency === "yearly" ? 12 : 1), followWeekday ? LAST_WEEKDAY : first.getUTCDate()).toISOString().slice(0, 10);
}

export function cycleDates(month: number, year: number, day: number) {
  const firstMonth = day === 1 ? month : month - 1;
  const cursor = cycleBoundary(year, firstMonth, day);
  const end = cycleBoundary(year, firstMonth + 1, day);
  const dates: string[] = [];
  while (cursor < end) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

export function periodForDate(iso: string, day: number) {
  const date = new Date(iso);
  const month = date.getUTCMonth() + 1;
  const year = date.getUTCFullYear();
  if (day === 1 || date < cycleBoundary(year, month, day)) return { month, year };
  return month === 12 ? { month: 1, year: year + 1 } : { month: month + 1, year };
}

// On payday the new income cycle starts, but spending still belongs to
// the calendar month. Other fixed cutoffs apply to both kinds of entry.
export function expenseCycleDay(day: number) {
  return day === LAST_WEEKDAY ? 1 : day;
}

export function budgetChartDates(month: number, year: number, day: number) {
  const dates = cycleDates(month, year, day);
  if (day !== LAST_WEEKDAY) return dates;
  const spending = cycleDates(month, year, 1);
  return [...dates.filter(date => date < spending[0]), ...spending];
}

// The selected month is the due month. The closing day is inclusive.
export function billDates(card: BillingDays, month: number, year: number) {
  const { closing_day: close, due_day: due } = card;
  if (!close || !due) return null;
  const closeMonth = close >= due ? month - 1 : month;
  const start = boundary(year, closeMonth - 1, close);
  start.setUTCDate(start.getUTCDate() + 1);
  return {
    start: start.toISOString().slice(0, 10),
    close: boundary(year, closeMonth, close).toISOString().slice(0, 10),
    due: boundary(year, month, due).toISOString().slice(0, 10),
  };
}

// Mirror card_invoice_month for the preview before the transaction is saved.
export function billForPurchase(card: BillingDays, iso: string, billingDay?: number | null) {
  const { closing_day: close, due_day: due } = card;
  if (!close || !due || !iso) return null;
  const purchase = new Date(iso);
  const offset = Number((billingDay ?? purchase.getUTCDate()) > close) + Number(close >= due);
  const date = boundary(purchase.getUTCFullYear(), purchase.getUTCMonth() + 1 + offset, due);
  return date.toISOString().slice(0, 10);
}

export function billStatus(dates: ReturnType<typeof billDates>, total: number, pending: number, today: string) {
  if (!total) return "Sem compras";
  if (!pending) return "Paga";
  if (!dates) return "Pendente";
  if (today > dates.due) return "Vencida";
  if (today === dates.due) return "Vence hoje";
  if (today > dates.close) return "Fechada";
  return today < dates.start ? "Futura" : "Aberta";
}

export function shortDate(iso: string) {
  return iso.slice(8, 10) + "/" + iso.slice(5, 7);
}
