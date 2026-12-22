import type { Recurrence, Frequency } from "../types/models";
import { toCents } from "./formatters.ts";

export const frequencies: Record<Frequency, string> = {
  weekly: "Semanal", biweekly: "Quinzenal · 14 dias", monthly: "Mensal", yearly: "Anual",
};

const charges = { weekly: 52, biweekly: 26, monthly: 12, yearly: 1 };

export function subscriptionCosts(schedules: Recurrence[]) {
  const annualCents = schedules.reduce((sum, item) =>
    item.type === "expense" && item.subscription && !item.paused && !item.finished
      ? sum + toCents(item.amount) * charges[item.frequency] : sum, 0);
  return { monthly: Math.round(annualCents / 12) / 100, annual: annualCents / 100 };
}

function normalized(value: string) {
  return value.trim().toLocaleLowerCase("pt-BR").normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ");
}

export function similarCharge(schedules: Recurrence[], name: string, amount: number, exclude?: string) {
  return schedules.find(item => item.id !== exclude && !item.finished && item.type === "expense"
    && normalized(item.description) === normalized(name) && toCents(item.amount) === toCents(amount));
}

export function dueLabel(days: number) {
  if (days === 0) return "Vence hoje";
  if (days === 1) return "Vence amanhã";
  return days < 0 ? "Em atraso" : `Vence em ${days} dias`;
}
