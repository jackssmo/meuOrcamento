import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { goalIcons } from "../planning/goalOptions";
import { ArrowRight } from "lucide-react";
import { useGoals, useMonthlyReport } from "../../hooks/useFinancialQueries";
import { FinancialRequestStatus } from "../ui/FinancialRequestStatus";
import { useFinancial } from "../../hooks/useFinancial";
import type { DailyRow } from "../../types/models";
import { formatCurrency, goalPlan } from "../../utils/formatters";
import { DailyChart } from "./DailyChart";

export function Goals() {
  const query = useGoals();
  if (query.isError) return <FinancialRequestStatus queries={[query]} />;
  const goals = query.data ?? [];
  if (!goals.length) return null;
  return (
    <section className="desk-panel">
      <header>
        <h2>Progresso das metas</h2>
        <Link to="/planning?tab=goals">Ver todas <ArrowRight size={15} /></Link>
      </header>
      {goals.slice(0, 3).map(goal => {
        const { percent: ratio, status } = goalPlan(goal.current_amount, goal.target_amount, goal.deadline);
        const { Icon } = goalIcons[goal.icon] ?? goalIcons.piggy;
        return (
          <div key={goal.id} className="goal-row">
            <span style={{ color: goal.color, backgroundColor: goal.color + "16" }}><Icon size={19} /></span>
            <div>
              <div><strong>{goal.name}</strong><b>{formatCurrency(goal.current_amount)} de {formatCurrency(goal.target_amount)}</b></div>
              {status !== "active" && <p className={status === "overdue" ? "text-xs text-[#b33a3a]" : "text-xs text-[#236344]"}>
                {status === "overdue" ? "Atrasada" : "Concluída"}
              </p>}
              <div><progress style={{ "--moss-primary": goal.color } as React.CSSProperties} aria-label={goal.name} max="100" value={ratio} /><small>{ratio}%</small></div>
            </div>
          </div>
        );
      })}
    </section>
  );
}

export function BalanceChart({ daily, annual }: { daily: DailyRow[]; annual: ReactNode }) {
  const { selectedMonth: month, selectedYear: year } = useFinancial();
  const [yearly, setYearly] = useState(false);
  const previous = useMonthlyReport(month === 1 ? 12 : month - 1, month === 1 ? year - 1 : year,
    !yearly && (month !== 1 || year > 1));

  return (
    <section className="desk-panel">
      <header>
        <h2>{yearly ? "Evolução anual" : <>Saldo previsto<span className="hidden sm:inline"> no mês</span></>}</h2>
        <div className="desk-switch">
          <button aria-pressed={!yearly} onClick={() => setYearly(false)}>Mês</button>
          <button aria-pressed={yearly} onClick={() => setYearly(true)}>Ano</button>
        </div>
      </header>
      {yearly ? <div className="desk-annual">{annual}</div> :
        <DailyChart key={year + "-" + month} rows={daily} previous={previous.isError ? [] : previous.data?.daily ?? []} month={month} year={year} />}
      {!yearly && previous.isError && <FinancialRequestStatus queries={[previous]} />}
    </section>
  );
}
