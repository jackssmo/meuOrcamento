export type TransactionType = "income" | "expense";

export interface Transaction {
  import_reference?: string | null;
  id: number;
  user_id?: number;
  description: string;
  amount: number;
  date: string;
  type: TransactionType;
  category: string;
  card?: string | null;
  account_id?: number | null;
  account_name?: string | null;
  is_fixed?: boolean | number;
  installments?: number;
  current_installment?: number;
  billing_day?: number | null;
  installment_group_id?: string | null;
  is_paid?: boolean | number;
  created_at?: string;
}

export type Frequency = "weekly" | "biweekly" | "monthly" | "yearly";

export interface Recurrence {
  id: string;
  description: string;
  type: TransactionType;
  category: string;
  card: string | null;
  amount: number;
  frequency: Frequency;
  start_date: string;
  end_date: string | null;
  paused: boolean;
  finished: boolean;
  subscription: boolean;
  reminder_days: number | null;
  upcoming: Transaction | null;
}

export interface RecurrenceOverview {
  schedules: Recurrence[];
  reminders: (Transaction & { days_left: number })[];
  suggestions: { label: string; amount: number; last_date: string; occurrences: number }[];
}

export interface CardItem {
  id: number;
  name: string;
  credit_limit: number;
  temporary_limit?: number | string | null;
  used_limit?: number;
  available_limit?: number;
  closing_day?: number | null;
  due_day?: number | null;
  created_at?: string;
}

export interface Budget {
  id: number;
  category: string;
  month: number;
  year: number;
  amount: number;
  rollover: boolean;
  carried_amount: number;
  spent_amount: number;
  remaining_amount: number;
}

export interface BudgetOverview {
  budgets: Budget[];
  previous: Record<string, number>;
  history_months: number;
  suggestions: Record<string, number>;
  unplanned: { category: string; spent_amount: number }[];
  created_at?: string;
}

export interface Goal {
  id: number;
  name: string;
  target_amount: number;
  current_amount: number;
  deadline?: string | null;
  completed_at: string | null;
  account_id: number | null;
  color: string;
  icon: "piggy" | "target" | "shield" | "wallet" | "bank" | "growth";
  created_at?: string;
}

export interface GoalMovement {
  id: string | number;
  kind: "opening" | "contribution" | "withdrawal";
  amount: number;
  balance_after: number;
  note: string;
  created_at: string | null;
}

export type CategoryType = "income" | "expense" | "both";

export interface Category {
  id: number;
  name: string;
  type: CategoryType;
  color?: string | null;
  created_at?: string;
}

export type AccountType = "checking" | "cash" | "savings" | "credit_card";

export interface Account {
  id: number;
  name: string;
  type: AccountType;
  initial_balance: number;
  current_balance: number;
  credit_limit?: number | null;
  closing_day?: number | null;
  due_day?: number | null;
  created_at?: string;
}

export interface FinancialSummary {
  totalIncome: number;
  totalExpense: number;
  paidExpense: number;
  pendingExpense: number;
  balance: number;
  currentBalance: number;
  unassignedBalance: number;
  projectedBalance: number;
  realizedBalance: number;
}

export interface MonthlyHistoryItem {
  month: number;
  income: number;
  expense: number;
}

export type DailyRow = { date: string; type: TransactionType; total: number | string };

export interface MonthlyReport {
  byCategory: { category: string; type: TransactionType; total: number | string }[];
  byCard: { card: string; total: number | string; unpaid_total: number | string }[];
  daily: DailyRow[];
}

export interface TransferInput {
  source_account_id: number;
  destination_account_id: number;
  amount: number;
  date: string;
  description: string;
}

export interface AccountTransfer extends TransferInput {
  id: number;
  source_name: string;
  destination_name: string;
}

export interface TransactionFilters {
  account_id?: number | "none";
  month: number;
  year: number;
  page: number;
  pageSize: number;
  type?: TransactionType;
  search?: string;
  status?: "paid" | "pending";
  category?: string;
  card?: string;
  group?: "card" | "category";
  sort?: "recent" | "date";
  onlyFirstInstallment?: boolean;
  recurring?: boolean;
}

export interface TransactionPage {
  data: Transaction[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}
