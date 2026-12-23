import { createContext, useContext } from "react";
import type { Transaction, TransactionType } from "../types/models";

interface FinancialContextValue {
  // Período Global
  selectedMonth: number;
  selectedYear: number;
  periodLabel: string;
  cycleDay: number;
  cycleRange: string;
  budgetLabel: string;
  dates: string[];
  nextMonth: () => void;
  prevMonth: () => void;
  setPeriod: (month: number, year: number) => void;
  resetToCurrentMonth: () => void;

  // Estado do Modal Global de Transação
  isTransactionModalOpen: boolean;
  editingTransaction: Transaction | null;
  defaultTransactionType: TransactionType;
  defaultRecurring: boolean;
  defaultDate: string | undefined;
  openNewTransaction: (type?: TransactionType, recurring?: boolean, date?: string) => void;
  openEditTransaction: (transaction: Transaction) => void;
  closeTransactionModal: () => void;
}

export const FinancialContext = createContext<FinancialContextValue | undefined>(undefined);

export function useFinancial() {
  const context = useContext(FinancialContext);
  if (!context) {
    throw new Error("useFinancial deve ser utilizado dentro de um FinancialProvider.");
  }
  return context;
}
