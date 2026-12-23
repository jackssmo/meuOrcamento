import {
  useCallback,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { FinancialContext } from "../hooks/useFinancial";
import { financeToday } from "../utils/formatters";
import { cycleDates, LAST_WEEKDAY, periodForDate, shortDate } from "../utils/financialCycle";
import { useAuth } from "./AuthContext";
import type { Transaction, TransactionType } from "../types/models";
import { MONTH_NAMES } from "../constants/designSystem";

export function FinancialProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const cycleDay = user?.cycle_day ?? 1;
  const [{ month: selectedMonth, year: selectedYear }, selectPeriod] = useState(() => {
    const month = Number(localStorage.getItem("selected_month"));
    const year = Number(localStorage.getItem("selected_year"));
    if (cycleDay === 1 && Number.isInteger(month) && month >= 1 && month <= 12 &&
        Number.isInteger(year) && year >= 1 && year <= 9999) return { month, year };
    return periodForDate(financeToday().iso, cycleDay);
  });
  const dates = useMemo(() => cycleDates(selectedMonth, selectedYear, cycleDay),
    [selectedMonth, selectedYear, cycleDay]);

  // Modal Global
  const [isTransactionModalOpen, setIsTransactionModalOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [defaultTransactionType, setDefaultTransactionType] = useState<TransactionType>("expense");

  // Persistir mês e ano no storage para conveniência
  const setPeriod = useCallback((month: number, year: number) => {
    if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 1 || year > 9999) return;
    selectPeriod({ month, year });
    if (cycleDay === 1) {
      localStorage.setItem("selected_month", String(month));
      localStorage.setItem("selected_year", String(year));
    }
  }, [cycleDay]);

  const nextMonth = useCallback(() => {
    if (selectedMonth === 12) {
      setPeriod(1, selectedYear + 1);
    } else {
      setPeriod(selectedMonth + 1, selectedYear);
    }
  }, [selectedMonth, selectedYear, setPeriod]);

  const prevMonth = useCallback(() => {
    if (selectedMonth === 1) {
      setPeriod(12, selectedYear - 1);
    } else {
      setPeriod(selectedMonth - 1, selectedYear);
    }
  }, [selectedMonth, selectedYear, setPeriod]);

  const resetToCurrentMonth = useCallback(() => {
    const today = periodForDate(financeToday().iso, cycleDay);
    setPeriod(today.month, today.year);
  }, [cycleDay, setPeriod]);

  // Modal Controls
  const [defaultRecurring, setDefaultRecurring] = useState(false);
  const [defaultDate, setDefaultDate] = useState<string>();
  const openNewTransaction = useCallback((type: TransactionType = "expense", recurring = false, date?: string) => {
    setDefaultDate(date);
    setDefaultRecurring(recurring);
    setEditingTransaction(null);
    setDefaultTransactionType(type);
    setIsTransactionModalOpen(true);
  }, []);

  const openEditTransaction = useCallback((transaction: Transaction) => {
    setEditingTransaction(transaction);
    setDefaultTransactionType(transaction.type);
    setIsTransactionModalOpen(true);
  }, []);

  const closeTransactionModal = useCallback(() => {
    setIsTransactionModalOpen(false);
    setEditingTransaction(null);
  }, []);

  const periodLabel = useMemo(() => {
    const monthName = MONTH_NAMES[selectedMonth - 1] || "";
    return `${monthName} de ${selectedYear}`;
  }, [selectedMonth, selectedYear]);

  const cycleRange = cycleDay === 1 ? "" : shortDate(dates[0]) + " a " + shortDate(dates[dates.length - 1]);
  const value = useMemo(
    () => ({
      cycleDay,
      cycleRange,
      budgetLabel: cycleDay === LAST_WEEKDAY ? "Receitas de " + cycleRange + " · Despesas do mês"
        : cycleRange ? "Ciclo de " + cycleRange : "",
      dates,
      selectedMonth,
      selectedYear,
      periodLabel,
      nextMonth,
      prevMonth,
      setPeriod,
      resetToCurrentMonth,
      isTransactionModalOpen,
      editingTransaction,
      defaultTransactionType,
      defaultRecurring,
      defaultDate,
      openNewTransaction,
      openEditTransaction,
      closeTransactionModal,
    }),
    [
      cycleDay,
      cycleRange,
      dates,
      selectedMonth,
      selectedYear,
      periodLabel,
      nextMonth,
      prevMonth,
      setPeriod,
      resetToCurrentMonth,
      isTransactionModalOpen,
      editingTransaction,
      defaultTransactionType,
      defaultRecurring,
      defaultDate,
      openNewTransaction,
      openEditTransaction,
      closeTransactionModal,
    ]
  );

  return <FinancialContext.Provider value={value}>{children}</FinancialContext.Provider>;
}
