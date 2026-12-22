import { Link } from "react-router-dom";
import { useFinancial } from "../../hooks/useFinancial";
import { useBudgets } from "../../hooks/useFinancialQueries";
import type { Budget, BudgetOverview } from "../../types/models";
import { budgetProgress, budgetTotals } from "../../utils/budgets";
import { formatCurrency } from "../../utils/formatters";
import { displayName } from "../../utils/transactionDisplay";
import { Card } from "../ui/Card";
import { FinancialRequestStatus } from "../ui/FinancialRequestStatus";

const tones = {
  ok: { color: "#236344", bar: "#39825b", label: "Dentro do limite" },
  warning: { color: "#98500e", bar: "#de8a2d", label: "Atenção" },
  full: { color: "#b33a3a", bar: "#c14b42", label: "Limite atingido" },
  over: { color: "#b33a3a", bar: "#c14b42", label: "Acima do limite" },
};

export function BudgetProgress({ item }: { item: Pick<Budget,"amount" | "spent_amount" | "carried_amount"> }) {
  const { level, percent, width } = budgetProgress(item);
  const tone = tones[level];
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex flex-wrap justify-between gap-1 text-xs font-semibold" style={{ color: tone.color }}>
        <span>{tone.label}</span>
        <span>{percent === null ? "Sem verba" : percent + "%"}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-[#ede7dc]" aria-hidden="true">
        <div className="h-full rounded-full transition-all" style={{ width: width + "%", backgroundColor: tone.bar }} />
      </div>
    </div>
  );
}

export function BudgetSummary({ data, compact = false }: { data: BudgetOverview; compact?: boolean }) {
  const totals = budgetTotals(data);
  const alerts = data.budgets.filter(item => budgetProgress(item).level !== "ok");
  return (
    <div className="space-y-4 tabular-nums">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        {([["Planejado", totals.amount], ["Acumulado", totals.carried_amount],
          ["Gasto com limite", totals.spent_amount], ["Disponível", totals.remaining_amount]] as const).map(([label, amount]) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs text-[#64756a]">{label}</dt>
            <dd className={`mt-1 text-base font-bold tracking-tight wrap-anywhere sm:text-lg ${amount < 0 ? "text-[#b33a3a]" : label === "Disponível" ? "text-[#236344]" : ""}`}>
              {formatCurrency(amount)}
            </dd>
          </div>
        ))}
      </dl>
      <BudgetProgress item={totals} />
      {alerts.length > 0 && (
        <div role="status" className="flex flex-wrap gap-2">
          {alerts.map(item => {
            const { level, percent } = budgetProgress(item);
            return (
              <span key={item.id} className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold wrap-anywhere ${level === "warning" ? "bg-[#fff3e0]" : "bg-[#fdf0ec]"}`}
                style={{ color: tones[level].color }}>
                {displayName(item.category)} · {percent === null ? "Sem verba" : percent + "%"} · {tones[level].label}
              </span>
            );
          })}
        </div>
      )}
      {totals.unplanned > 0 && <p className="text-xs text-[#64756a]">
        Outros <strong>{formatCurrency(totals.unplanned)}</strong> em categorias sem limite{compact ? "." : ". Esses gastos ficam fora do saldo disponível acima."}
      </p>}
    </div>
  );
}

export function BudgetWidget() {
  const { selectedMonth, selectedYear } = useFinancial();
  const query = useBudgets(selectedMonth, selectedYear);
  const hasBudget = Boolean(query.data?.budgets.length);
  return (
    <Card padding="md" className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold">Orçamento do mês</h2>
        <Link to="/planning?tab=budgets" className="text-xs font-bold text-[#236344] hover:underline">
          {hasBudget ? "Ver categorias" : "Planejar gastos"} →
        </Link>
      </div>
      {!query.data || query.isError ? <FinancialRequestStatus queries={[query]} />
        : hasBudget ? <BudgetSummary data={query.data} compact />
        : <p className="text-sm text-[#64756a]">Defina limites por categoria para acompanhar seus gastos e receber alertas.</p>}
    </Card>
  );
}
