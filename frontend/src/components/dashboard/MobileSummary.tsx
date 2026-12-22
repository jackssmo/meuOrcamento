import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, Clock, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import type { FinancialSummary } from "../../types/models";
import { formatCurrency } from "../../utils/formatters";
import { Card } from "../ui/Card";

export function MobileSummary({ summary }: { summary: FinancialSummary }) {
  return (
    <Card className="mobile-summary tabular-nums">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-[#64756a]">Saldo do mês</h3>
          <strong className={summary.projectedBalance < 0 ? "text-[#b33a3a]" : "text-[#152e22]"}>
            {formatCurrency(summary.projectedBalance)}
          </strong>
        </div>
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#eef7f2] text-[#236344]">
          <Wallet size={21} />
        </span>
      </div>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-2 text-sm text-[#64756a]">
        Saldo realizado
        <b className={summary.realizedBalance < 0 ? "text-[#b33a3a]" : "text-[#152e22]"}>{formatCurrency(summary.realizedBalance)}</b>
      </p>
      <dl>
        <div className="text-[#1b6e44]">
          <dt><TrendingUp size={16} /> Receitas</dt>
          <dd>{formatCurrency(summary.totalIncome)}</dd>
        </div>
        <div className="text-[#b33a3a]">
          <dt><TrendingDown size={16} /> Despesas</dt>
          <dd>{formatCurrency(summary.totalExpense)}</dd>
        </div>
      </dl>
      <div className="mobile-payment">
        <span><CheckCircle2 size={14} /> Pagas <b>{formatCurrency(summary.paidExpense)}</b></span>
        {summary.pendingExpense > 0 ? (
          <Link to="/transactions?status=pending">
            <Clock size={14} /> Pendentes <b>{formatCurrency(summary.pendingExpense)}</b>
            <ArrowRight size={14} />
          </Link>
        ) : <span><CheckCircle2 size={14} /> Sem pendências</span>}
      </div>
      <Link to="/settings?tab=accounts" className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#236344]">
        Ver saldo das contas <ArrowRight size={13} />
      </Link>
    </Card>
  );
}
