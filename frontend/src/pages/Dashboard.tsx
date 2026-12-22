import {PersonalPanels} from "../components/dashboard/PersonalPanels";
import { BudgetWidget } from "../components/planning/BudgetSummary";
import { ReminderNotice } from "../components/planning/RecurrencesTab";
import { useAnnualReport, useCards, useMonthlyReport, useSummary, useTransactions } from "../hooks/useFinancialQueries";
import { useTogglePayment } from "../hooks/useFinancialMutations";
import { FinancialRequestStatus } from "../components/ui/FinancialRequestStatus";
import { BalanceChart, Goals } from "../components/dashboard/DashboardPanels";
import { MobileSummary } from "../components/dashboard/MobileSummary";
import { cardReport } from "../utils/cardReport";
import { DesktopDashboard } from "../components/dashboard/DesktopDashboard";
import { useDesktop } from "../hooks/useDesktop";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Bell,
  PieChart,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useFinancial } from "../hooks/useFinancial";
import { Card, CardHeader } from "../components/ui/Card";
import { formatCurrency } from "../utils/formatters";
import { AnnualEvolutionChart } from "../components/dashboard/AnnualEvolutionChart";
import { CategoryDistribution } from "../components/dashboard/CategoryDistribution";
import { CreditCardsWidget } from "../components/dashboard/CreditCardsWidget";
import { RecentTransactionsWidget } from "../components/dashboard/RecentTransactionsWidget";
function AnnualHistory() {
  const { selectedMonth, selectedYear, setPeriod } = useFinancial();
  const history = useAnnualReport(selectedYear);
  if (!history.data || history.isError) return <FinancialRequestStatus queries={[history]} />;
  return (
    <AnnualEvolutionChart
      data={history.data.monthly}
      selectedMonth={selectedMonth}
      selectedYear={selectedYear}
      onSelectMonth={month => setPeriod(month, selectedYear)}
    />
  );
}

export function Dashboard() {
  const desktop = useDesktop();
  const { user } = useAuth();
  const userName = user?.name ? user.name.split(" ")[0] : "Usuário";

  const {
    selectedMonth,
    selectedYear,
    periodLabel,
    cycleRange,
    openEditTransaction,
  } = useFinancial();

  const summaryQuery = useSummary(selectedMonth, selectedYear);
  const report = useMonthlyReport(selectedMonth, selectedYear);
  const cardQuery = useCards();
  const transactions = useTransactions({
    month: selectedMonth, year: selectedYear, page: 1, pageSize: 6, sort: "recent", onlyFirstInstallment: true,
  });
  const handleTogglePaid = useTogglePayment();

  if (!summaryQuery.data || !report.data || summaryQuery.isError || report.isError) {
    return <FinancialRequestStatus queries={[summaryQuery, report]} />;
  }
  const summary = summaryQuery.data;
  const { daily, byCategory, byCard } = report.data;
  const categoryTotals = Object.fromEntries(
    byCategory.filter(item => item.type === "expense").map(item => [item.category, Number(item.total)]),
  );
  const bills = cardReport(byCard);
  const annual = <AnnualHistory />;

  const recent = (
    <Card padding="md">
      <CardHeader
        title="Transações Recentes"
        subtitle={`Lançamentos de ${periodLabel}`}
        action={
          <Link
            to="/transactions"
            className="inline-flex items-center gap-1 text-xs font-bold text-[#236344] hover:underline"
          >
            <span>Ver todas</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        }
      />

      {!transactions.data || transactions.isError ? <FinancialRequestStatus queries={[transactions]} /> : <RecentTransactionsWidget
        transactions={transactions.data.data}
        onTogglePaid={handleTogglePaid}
        onEdit={openEditTransaction}
      />}
    </Card>
  );

  const cards = (
    <Card padding="md">
      <CardHeader
        title="Cartões e Limites"
        subtitle="Faturas do mês e limite disponível"
        action={
          <Link
            to="/planning"
            className="text-xs font-bold text-[#236344] hover:underline"
          >
            Gerenciar
          </Link>
        }
      />

      {!cardQuery.data || cardQuery.isError ? <FinancialRequestStatus queries={[cardQuery]} /> : <CreditCardsWidget
        cards={cardQuery.data}
        cardTotals={bills.total}
        cardUnpaidTotals={bills.pending}
        selectedMonth={selectedMonth}
        selectedYear={selectedYear}
      />}
    </Card>
  );

  if (desktop) {
    return (
      <DesktopDashboard summary={summary} categories={categoryTotals} daily={daily}
        annual={annual} recent={recent} cards={cards} />
    );
  }

  return (
    <div className="mobile-overview space-y-4 sm:space-y-5 animate-in fade-in duration-150">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold tracking-tight">Olá, {userName}</h2>
          <div className="flex items-center gap-3 text-[#236344]">
            <Link to="/transactions?tools=notices" aria-label="Central de notificações" className="p-1"><Bell size={18} /></Link>
            <Link to="/reports" className="inline-flex items-center gap-1.5 text-sm font-semibold">
              <PieChart size={16} /> Relatórios
            </Link>
          </div>
        </div>
        <p className="mt-0.5 text-sm text-[#64756a]">{periodLabel}</p>
        {cycleRange && <Link className="text-xs font-semibold text-[#236344]" to="/settings?tab=preferences">Ciclo de {cycleRange}</Link>}
      </div>
      <MobileSummary summary={summary} />
      <PersonalPanels device="mobile" balance={summary.currentBalance} panels={{
        Lembretes:<ReminderNotice/>,Evolução:<BalanceChart daily={daily} annual={annual}/>,
        Recentes:recent,Categorias:<Card padding="md">
        <CardHeader
          title="Despesas por Categoria"
          subtitle={formatCurrency(summary.totalExpense)}
          action={<PieChart className="w-4 h-4 text-[#64756a]" />}
        />

        <CategoryDistribution
          categoryTotals={categoryTotals}
          totalExpense={summary.totalExpense}
        />
      </Card>,Orçamentos:<BudgetWidget/>,Metas:<Goals/>,Cartões:cards
      }}/>
    </div>
  );
}
