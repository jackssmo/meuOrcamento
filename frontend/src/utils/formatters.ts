export function toCents(value: number | string) {
  return Math.round(Number(value) * 100);
}

export function goalProgress(current: number, target: number) {
  const saved = toCents(current);
  const total = toCents(target);
  return {
    remaining: Math.max(0, total - saved) / 100,
    percent: total > 0 ? Math.min(100, Math.floor(saved * 100 / total)) : 0,
  };
}

const calendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
});

export function financeToday(now = new Date()) {
  const parts = Object.fromEntries(calendar.formatToParts(now).map(p => [p.type, p.value]));
  return {
    month: Number(parts.month),
    year: Number(parts.year),
    iso: [parts.year, parts.month, parts.day].join("-"),
  };
}

export function goalPlan(current: number, target: number, deadline?: string | null, today = financeToday().iso) {
  const progress = goalProgress(current, target);
  const due = deadline?.slice(0, 10);
  const status = progress.remaining === 0 ? "completed" : due && due < today ? "overdue" : "active";
  // Each calendar month from now through the deadline allows one deposit.
  const monthIndex = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7));
  const months = status !== "active" ? 0 : due ? monthIndex(due) - monthIndex(today) + 1 : null;
  const monthly = months ? Math.ceil(toCents(progress.remaining) / months) / 100 : null;
  return { ...progress, status, months, monthly };
}

export const formatCurrency = (value: number) => {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);
};

export const formatDate = (dateString: string) => {
  const date = new Date(dateString);
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "UTC",
  }).format(date);
};

export const formatCurrencyInput = (value: string): string => {
  const digits = value.replace(/\D/g, "");
  if (!digits) return "";
  const numeric = Number(digits) / 100;
  return new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(numeric);
};

export const splitAmountInCents = (amount: number, parts: number): number[] => {
  const totalCents = toCents(amount);
  if (!Number.isInteger(parts) || parts < 1 || parts > 60 || totalCents < parts || totalCents / 100 !== amount) return [];
  const baseCents = Math.floor(totalCents / parts);
  const remainder = totalCents % parts;
  return Array.from({ length: parts }, (_, index) => baseCents + (index < remainder ? 1 : 0));
};
