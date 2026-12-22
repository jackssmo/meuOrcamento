import { useMutation, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { api } from "../services/api";
import { refreshAfterChange, type FinancialChange } from "../services/financialCache";
import type { Account, Budget, CardItem, Frequency, Category, Goal, Transaction, TransferInput } from "../types/models";

function useFinancialMutation<Input, Result>(change: FinancialChange, mutationFn: (input: Input) => Promise<Result>) {
  const client = useQueryClient();
  return useMutation({ mutationFn, onSuccess: () => refreshAfterChange(client, change) });
}

type Fields = {
  budgets: Pick<Budget, "month" | "year" | "category" | "amount" | "rollover">;
  cards: Pick<CardItem, "name" | "credit_limit" | "closing_day" | "due_day">;
  categories: Pick<Category, "name" | "type" | "color">;
  accounts: Pick<Account, "name" | "type" | "initial_balance" | "credit_limit" | "closing_day" | "due_day">;
  goals: Pick<Goal, "name" | "target_amount" | "deadline" | "account_id" | "color" | "icon"> & { current_amount?: number };
};

export function useSaveResource<K extends keyof Fields>(resource: K) {
  return useFinancialMutation(resource, async ({ id, data }: { id?: number; data: Fields[K] }) => {
    const url = `/financial/${resource}`;
    if (id === undefined) await api.post(url, data);
    else await api.patch(`${url}/${id}`, data);
  });
}

export function useDeleteResource(resource: keyof Fields) {
  return useFinancialMutation(resource, async (id: number) => {
    await api.delete(`/financial/${resource}/${id}`);
  });
}

type Period = { month: number; year: number };

export function useCopyBudget() {
  return useFinancialMutation("budgets", async (period: Period) =>
    (await api.post<{ copied: number }>("/financial/budgets/copy", period)).data);
}

export function useMoveBudget() {
  return useFinancialMutation("budgets", async (data: Period & { source_id: number; destination_id: number; amount: number }) => {
    await api.post("/financial/budgets/transfer", data);
  });
}

export function useGoalMovement() {
  type Input = { id: number; kind: "contribution" | "withdrawal"; amount: number; note: string };
  return useFinancialMutation("goals", async ({ id, kind, amount, note }: Input) => {
    const path = kind === "withdrawal" ? "withdrawals" : "contributions";
    await api.post(`/financial/goals/${id}/${path}`, { amount, note });
  });
}

export function usePayBill() {
  return useFinancialMutation("transactions", async ({ id, month, year, account_id }: { id: number; month: number; year: number; account_id?: number }) => {
    const response = await api.post<{ message: string }>(`/financial/cards/${id}/pay`, { month, year, account_id });
    return response.data;
  });
}


export function useSaveTransfer() {
  return useFinancialMutation("transfers", async ({ id, data }: { id?: number; data: TransferInput }) => {
    if (id === undefined) await api.post("/financial/transfers", data);
    else await api.put(`/financial/transfers/${id}`, data);
  });
}

export function useDeleteTransfer() {
  return useFinancialMutation("transfers", async (id: number) => {
    await api.delete(`/financial/transfers/${id}`);
  });
}

export function usePauseRecurrence() {
  return useFinancialMutation("transactions", async ({ id, paused }: { id: string; paused: boolean }) => {
    await api.patch(`/financial/recurrences/${encodeURIComponent(id)}`, { paused });
  });
}

type TransactionInput = Pick<Transaction, "account_id" | "description" | "amount" | "date" | "type" | "category" | "card" | "is_paid" | "is_fixed" | "installments">
  & { frequency?: Frequency; recurrence_end_date?: string | null; subscription?: boolean; reminder_days?: number | null };

export function useSaveTransaction() {
  return useFinancialMutation("transactions", async ({ id, data, series }: { id?: number; data: TransactionInput; series: boolean }) => {
    if (id === undefined) await api.post("/transactions", data);
    else await api.put(`/transactions/${id}${series ? "?scope=series" : ""}`, data);
  });
}

export function useDeleteTransaction() {
  return useFinancialMutation("transactions", async ({ id, scope }: { id: number; scope?: "series" }) => {
    const response = await api.delete<{ message: string }>(`/transactions/${id}`, { params: { scope } });
    return response.data;
  });
}

export function useTogglePayment() {
  const payment = useFinancialMutation("transactions", async (transaction: Transaction) => {
    await api.patch(`/transactions/${transaction.id}/payment`, { is_paid: !transaction.is_paid });
  });
  return (transaction: Transaction) => {
    payment.mutate(transaction, {
      onSuccess: () => toast.success(transaction.is_paid ? "Marcada como pendente!" : "Marcada como paga!"),
      onError: () => toast.error("Não foi possível atualizar o pagamento."),
    });
  };
}
