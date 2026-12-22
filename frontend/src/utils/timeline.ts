import { toCents } from "./formatters.ts";

export interface TimelineEntry {
  id: string;
  date: string;
  description: string;
  type: "income" | "expense";
  paid: boolean;
  recurring: boolean;
  expected?: boolean;
  amount: number;
  card: string | null;
  due: string | null;
}

export interface Timeline {
  today: string;
  until: string;
  currentBalance: number | null;
  entries: TimelineEntry[];
}

export function calendarDays(dates: string[], entries: TimelineEntry[]) {
  const days = dates.map(date => ({
    date, income: 0, expense: 0, pending: false, recurring: false,
    entries: [] as TimelineEntry[], bills: new Map<string, { total: number; pending: number }>(),
  }));
  const byDate = new Map(days.map(day => [day.date, day]));
  for (const entry of entries) {
    const day = byDate.get(entry.date);
    const cents = toCents(entry.amount);
    const pending = entry.type === "expense" && !entry.paid;
    if (day) {
      day.entries.push(entry);
      day[entry.type] += cents;
      day.pending ||= pending;
      day.recurring ||= entry.recurring;
    }
    const due = entry.due && byDate.get(entry.due);
    if (due && entry.card) {
      const bill = due.bills.get(entry.card) ?? { total: 0, pending: 0 };
      bill.total += cents;
      if (pending) bill.pending += cents;
      due.pending ||= pending;
      due.bills.set(entry.card, bill);
    }
  }
  return days;
}

export type Horizon = 30 | 60 | 90 | "year";

export interface Commitment {
  sourceId: string;
  date: string;
  label: string;
  cents: number;
  confirmed: boolean;
  recurring: boolean;
  purchases?: TimelineEntry[];
}

// The API already includes received income and paid expenses through today
// in currentBalance. Future income is a forecast even when is_paid is true.
export function forecast(data: Timeline, horizon: Horizon) {
  const commitments: Commitment[] = [];
  const bills = new Map<string, Commitment>();
  for (const item of data.entries) {
    const income = item.type === "income";
    if (((income && !item.expected) || item.paid) && item.date <= data.today) continue;
    const cents = toCents(item.amount);
    if (!income && !item.paid && item.card && item.due) {
      const key = item.due + item.card;
      let bill = bills.get(key);
      if (!bill) {
        bill = { sourceId: "bill:" + key, date: item.due, label: "Fatura · " + item.card, cents: 0, confirmed: false, recurring: false, purchases: [] };
        bills.set(key, bill);
        commitments.push(bill);
      }
      bill.purchases!.push(item);
      bill.cents -= cents;
      bill.recurring ||= item.recurring;
    } else {
      commitments.push({ sourceId: item.id, date: item.date, label: item.description, cents: income ? cents : -cents,
        confirmed: !income && item.paid, recurring: item.recurring });
    }
  }
  commitments.sort((a, b) => a.date.localeCompare(b.date));
  let index = 0;
  const opening = toCents(data.currentBalance ?? 0);
  let confirmed = opening;
  let income = 0, expense = 0, overdue = 0;
  const days = [];
  const cursor = new Date(data.today);
  const end = new Date(data.until);
  while (cursor < end && (horizon === "year" || days.length < horizon)) {
    const date = cursor.toISOString().slice(0, 10);
    const items: Commitment[] = [];
    while (index < commitments.length && commitments[index].date <= date) {
      const item = commitments[index++];
      items.push(item);
      if (item.date < data.today) overdue -= item.cents;
      if (item.confirmed) confirmed += item.cents;
      else if (item.cents > 0) income += item.cents;
      else expense -= item.cents;
    }
    days.push({ date, confirmed, balance: confirmed + income - expense, items });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return { days, income, expense, overdue, confirmedOut: opening - confirmed, firstNegative: days.findIndex(day => day.balance < 0) };
}

export type ForecastDay = ReturnType<typeof forecast>["days"][number];
