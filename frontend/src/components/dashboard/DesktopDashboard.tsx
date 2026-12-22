import {PersonalPanels} from "./PersonalPanels";
import { BudgetWidget } from "../planning/BudgetSummary";
import { ReminderNotice } from "../planning/RecurrencesTab";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Clock, CheckCircle2, TrendingUp, TrendingDown } from "lucide-react";
import { BalanceChart, Goals } from "./DashboardPanels";
import { DEFAULT_CATEGORY_LABELS, SYSTEM_CATEGORY_COLORS } from "../../constants/designSystem";
import { formatCurrency } from "../../utils/formatters";
import type { FinancialSummary } from "../../types/models";
import type { DailyRow } from "../../types/models";
import "./desktopDashboard.css";

const symbols: Record<string, string> = {
  moradia: "M3 10 12 3 21 10V21H15V14H9V21H3Z",
  alimentacao: "M4 3V9Q4 12 7 12T10 9V3M7 3V21M19 21V3Q14 6 14 14H19",
  transporte: "M3 17V11L6 5H18L21 11V17ZM3 11H21M6 14H8M16 14H18M5 17V20M19 17V20",
  saude: "M9 3H15V9H21V15H15V21H9V15H3V9H9Z",
  compras: "M4 8H20L21 21H3ZM8 10V7A4 4 0 0 1 16 7V10",
  lazer: "M4 5H20V19H4ZM8 5V19M16 5V19M4 10H8M4 14H8M16 10H20M16 14H20",
  educacao: "M2 9 12 4 22 9 12 14ZM6 12V17Q12 22 18 17V12M22 9V17",
  assinaturas: "M3 5H21V17H3ZM8 21H16M12 17V21M10 8L15 11 10 14Z",
};

function Categories({ totals, expense }: { totals: Record<string, number>; expense: number }) {
  const [descending, setDescending] = useState(true);
  const entries = Object.entries(totals).filter(([, value]) => value > 0).sort((a, b) => b[1] - a[1]);
  const rows = entries.map(([name, value], index) => ({
    name, value, color: SYSTEM_CATEGORY_COLORS[index % SYSTEM_CATEGORY_COLORS.length],
  }));
  if (!descending) rows.reverse();
  return (
    <section className="desk-panel">
      <header><h2>Despesas por categoria</h2>
        {rows.length > 1 && <button onClick={() => setDescending(!descending)}>
          {descending ? <TrendingDown size={15} /> : <TrendingUp size={15} />}
          {descending ? "Maior valor" : "Menor valor"}
        </button>}
      </header>
      {!rows.length ? <p className="desk-empty">Nenhuma despesa neste mês.</p> :
        <ul className="category-rows">
          {rows.map(({ name, value, color }) => {
            const ratio = expense > 0 ? value / expense * 100 : 0;
            const key = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
            return (
              <li key={name}>
                <span style={{ background: color }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white"
                    strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
                    <path d={symbols[key] ?? "M3 3H12L22 13 13 22 3 12ZM8 8H8.1"} />
                  </svg>
                </span>
                <div>
                  <div><strong>{DEFAULT_CATEGORY_LABELS[name] ?? name}</strong><b>{formatCurrency(value)}</b></div>
                  <div><progress value={ratio} max="100" aria-label={name} /><small>{Math.round(ratio)}%</small></div>
                </div>
              </li>
            );
          })}
        </ul>}
    </section>
  );
}

export function DesktopDashboard({ summary, categories, daily, annual, recent, cards }: {
  summary: FinancialSummary;
  categories: Record<string, number>;
  daily: DailyRow[];
  annual: ReactNode;
  recent: ReactNode;
  cards: ReactNode;
}) {
  const pending = summary.pendingExpense > 0;

  return (
    <div className="desk-dashboard tabular-nums">
      <section className="desk-panel desk-summary">
        <div className="flex items-center justify-between gap-2">
          <h2>Saldo do mês</h2>
          <Link className="inline-flex items-center gap-1 text-xs font-semibold text-[#236344] hover:underline" to="/settings?tab=accounts">
            Ver saldo das contas <ArrowRight size={14} />
          </Link>
        </div>
        <strong className={summary.projectedBalance < 0 ? "expense" : ""}>{formatCurrency(summary.projectedBalance)}</strong>
        <div className="desk-chips">
          <span><CheckCircle2 size={14} /> Despesas pagas <b>{formatCurrency(summary.paidExpense)}</b></span>
          <span><Clock size={14} /> Pendentes <b>{formatCurrency(summary.pendingExpense)}</b></span>
        </div>
        <dl>
          <div><dt>Receitas do mês</dt><dd className="income">{formatCurrency(summary.totalIncome)}</dd></div>
          <div><dt>Despesas do mês</dt><dd className="expense">{formatCurrency(summary.totalExpense)}</dd></div>
          <div><dt>Saldo realizado</dt><dd className={summary.realizedBalance < 0 ? "expense" : ""}>{formatCurrency(summary.realizedBalance)}</dd></div>
        </dl>
      </section>
      <div className={"desk-notice" + (pending ? " pending" : "")}>
        {pending ? <><Clock size={17} /> Há despesas pendentes neste mês.
          <Link to="/transactions?status=pending">Ver pendências <ArrowRight size={15} /></Link></>
          : <><CheckCircle2 size={17} /> Nenhuma despesa pendente neste mês.</>}
      </div>
      <PersonalPanels device="desktop" balance={summary.currentBalance} panels={{
        Lembretes:<ReminderNotice/>,
        Análise:<div className="desk-analysis">
          <Categories totals={categories} expense={summary.totalExpense} />
          <BalanceChart daily={daily} annual={annual} />
        </div>,
        Orçamentos:<BudgetWidget/>,Metas:<Goals/>,Atividade:<div className="desk-activity">{recent}{cards}</div>
      }}/>
    </div>
  );
}
