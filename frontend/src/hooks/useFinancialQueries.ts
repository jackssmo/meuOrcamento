import type { ReportParams, ReportData } from "../utils/advancedReport";
import type { Timeline } from "../utils/timeline";
import { useQuery } from "@tanstack/react-query";
import { api } from "../services/api";
import { keys } from "../services/financialCache";
import type {
  Account, AccountTransfer, BudgetOverview, CardItem, Category, FinancialSummary, Goal, GoalMovement,
  MonthlyHistoryItem, MonthlyReport, RecurrenceOverview, TransactionFilters, TransactionPage,
} from "../types/models";

function useFinancialQuery<T>(queryKey: readonly unknown[], url: string, params?: object, enabled = true) {
  return useQuery({
    queryKey,
    enabled,
    queryFn: async ({ signal }) => (await api.get<T>(url, { params, signal })).data,
  });
}

export function useAdvancedReport(params: ReportParams) {
  return useFinancialQuery<ReportData>(keys.advanced(params), "/financial/reports/advanced", params);
}

export function useTimeline(period?: { month: number; year: number }) {
  return useQuery({
    queryKey: keys.timeline(period), refetchInterval: 5 * 60 * 1000,
    queryFn: async ({ signal }) => (await api.get<Timeline>("/financial/timeline", { params: period, signal })).data,
  });
}

export function useSummary(month: number, year: number) {
  return useFinancialQuery<FinancialSummary>(keys.summary(month, year), "/transactions/summary", { month, year });
}

export function useTransactions(filters: TransactionFilters) {
  return useFinancialQuery<TransactionPage>(keys.transactions(filters), "/transactions", filters);
}

export function useMonthlyReport(month: number, year: number, enabled = true) {
  return useFinancialQuery<MonthlyReport>(keys.monthly(month, year), "/financial/reports/monthly", { month, year }, enabled);
}

export function useAnnualReport(year: number) {
  return useFinancialQuery<{ monthly: MonthlyHistoryItem[] }>(keys.annual(year), "/financial/reports/monthly", { year });
}

type BillItem = { id: number; description: string; date: string; amount: number; is_paid: boolean };

export function useCardBill(id: number, month: number, year: number, enabled: boolean) {
  return useFinancialQuery<BillItem[]>(keys.bill(id, month, year), `/financial/cards/${id}/bill`, { month, year }, enabled);
}

export function useRecurrences(enabled = true) {
  return useQuery({
    queryKey: keys.recurrences, enabled,
    queryFn: async ({ signal }) => (await api.get<RecurrenceOverview>("/financial/recurrences", { signal })).data,
    refetchInterval: 15 * 60 * 1000,
  });
}

export function useBudgets(month: number, year: number) {
  return useFinancialQuery<BudgetOverview>(keys.budgets(month, year), "/financial/budgets/overview", { month, year });
}

export function useCards(enabled = true) {
  return useFinancialQuery<CardItem[]>(keys.cards, "/financial/cards", undefined, enabled);
}

export type CategoryOption = Pick<Category, "name" | "type"> & { historical: boolean };

export function useCategoryOptions() {
  return useFinancialQuery<CategoryOption[]>(keys.categoryOptions, "/financial/categories", { options: 1 });
}

export function useCategories(enabled = true) {
  return useFinancialQuery<Category[]>(keys.categories, "/financial/categories", undefined, enabled);
}

export function useGoalHistory(id: number) {
  return useFinancialQuery<GoalMovement[]>([...keys.goals, id, "movements"], `/financial/goals/${id}/movements`);
}

export function useGoals(enabled = true) {
  return useFinancialQuery<Goal[]>(keys.goals, "/financial/goals", undefined, enabled);
}

export function useTransfers(month: number, year: number) {
  return useFinancialQuery<AccountTransfer[]>(keys.transfers(month, year), "/financial/transfers", { month, year });
}

export function useAccounts(enabled = true) {
  return useFinancialQuery<Account[]>(keys.accounts, "/financial/accounts", undefined, enabled);
}
