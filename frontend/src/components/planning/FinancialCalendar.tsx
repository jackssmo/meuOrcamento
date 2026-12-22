import { useRef, useState } from "react";
import { Clock, CreditCard, RotateCcw, TrendingUp } from "lucide-react";
import { Link } from "react-router-dom";
import { useFinancial } from "../../hooks/useFinancial";
import { useTimeline } from "../../hooks/useFinancialQueries";
import { cycleDates, shortDate } from "../../utils/financialCycle";
import { formatCurrency, formatDate } from "../../utils/formatters";
import { calendarDays } from "../../utils/timeline";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { FinancialRequestStatus } from "../ui/FinancialRequestStatus";
import "./timeline.css";

const weekdays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const compact = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1, notation: "compact" });
const money = (cents: number) => formatCurrency(cents / 100);
const short = (cents: number) => cents >= 100000 ? compact.format(cents / 100) : money(cents).replace(/^R\$\s*/, "");

export default function FinancialCalendar() {
  const { selectedMonth: month, selectedYear: year, setPeriod, periodLabel, openNewTransaction } = useFinancial();
  const detail = useRef<HTMLHeadingElement>(null);
  const [chosen, choose] = useState("");
  const query = useTimeline({ month, year });
  if (!query.data || query.isError) return <FinancialRequestStatus queries={[query]} />;
  const { today, entries } = query.data;
  const dates = cycleDates(month, year, 1);
  const days = calendarDays(dates, entries);
  const selected = days.find(d => d.date === chosen) ?? days.find(d => d.date === today) ?? days[0];
  const offset = new Date(dates[0]).getUTCDay();
  const income = days.reduce((sum, day) => sum + day.income, 0);
  const expense = days.reduce((sum, day) => sum + day.expense, 0);
  const unpaidBills = days.reduce((sum, day) => sum + [...day.bills.values()].reduce((s, b) => s + b.pending, 0), 0);

  function showDay(date: string) {
    choose(date);
    // On narrow layouts the panel sits below the grid. Reveal its actions too.
    requestAnimationFrame(() => detail.current?.scrollIntoView({ block: "nearest" }));
  }

  function goToday() {
    choose(today);
    setPeriod(Number(today.slice(5, 7)), Number(today.slice(0, 4)));
  }

  return (
    <section className="timeline space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="hidden text-lg font-bold sm:block">{periodLabel}</h2>
        <span className="text-sm font-semibold sm:hidden">Selecione o dia</span>
        <div className="flex items-center gap-3">
          <Button size="sm" variant="outline" onClick={goToday}>Hoje</Button>
          <Link className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#236344]" to="/planning?tab=forecast">
            <TrendingUp size={16} /> Ver previsão
          </Link>
        </div>
      </header>
      <dl className="flow-summary">
        <div><dt>Receitas</dt><dd className="flow-in">{money(income)}</dd></div>
        <div><dt>Despesas</dt><dd className="flow-out">{money(expense)}</dd></div>
        <div><dt>Faturas em aberto no mês</dt><dd>{money(unpaidBills)}</dd></div>
      </dl>
      <div className="calendar-layout">
        <Card padding="none" className="min-w-0 overflow-hidden">
          <div className="grid grid-cols-7 text-center text-xs font-semibold text-[#64756a]">
            {weekdays.map(w => <span className="py-3" key={w}>{w}</span>)}
          </div>
          <div className="month-grid">
            {days.map((day, i) => {
              const bills = day.bills.size > 0;
              const label = [formatDate(day.date), day.income && "Receitas " + money(day.income),
                day.expense && "Despesas " + money(day.expense), bills && "Fatura",
                day.pending && "Pagamento pendente", day.recurring && "Recorrente"].filter(Boolean).join(", ");
              return (
                <button key={day.date} style={i === 0 ? { gridColumnStart: offset + 1 } : undefined}
                  onClick={() => showDay(day.date)} aria-label={label} title={label}
                  aria-current={day.date === today ? "date" : undefined} aria-pressed={selected.date === day.date}>
                  <span className="date-num">{i + 1}</span>
                  <span className="day-marks">
                    {!!day.income && <i className="flow-in">+{short(day.income)}</i>}
                    {!!day.expense && <i className="flow-out">−{short(day.expense)}</i>}
                  </span>
                  <span className="day-symbols">
                    {bills && <CreditCard size={13} />}
                    {day.recurring && <RotateCcw size={12} />}
                    {day.pending && <Clock size={12} className="text-[#a75809]" />}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="flow-key">
            <span><i className="flow-in" /> Receita</span><span><i className="flow-out" /> Despesa</span>
            <span><CreditCard size={14} /> Fatura</span><span><RotateCcw size={13} /> Recorrente</span>
            <span><Clock size={13} className="text-[#a75809]" /> Pendente</span>
          </div>
        </Card>
        <Card padding="sm" className="min-w-0 space-y-4" aria-live="polite">
          <h3 ref={detail} className="day-detail font-bold">{weekdays[new Date(selected.date).getUTCDay()]} · {formatDate(selected.date)}</h3>
          <div className="grid grid-cols-2 gap-2">
            <Button size="sm" variant="outline" onClick={() => openNewTransaction("income", false, selected.date)}>+ Receita</Button>
            <Button size="sm" onClick={() => openNewTransaction("expense", false, selected.date)}>+ Despesa</Button>
          </div>
          <div className="flex flex-wrap justify-between gap-1 text-sm font-semibold">
            <span className="flow-in">+ {money(selected.income)}</span>
            <span className="flow-out">− {money(selected.expense)}</span>
          </div>
          {[...selected.bills].map(([card, bill]) => (
            <div key={card} className="rounded-xl bg-[#f8f4eb] p-3 text-sm wrap-anywhere">
              <strong className="flex items-center gap-2"><CreditCard size={16} /> Fatura · {card}</strong>
              <p className="mt-1">Total de {money(bill.total)}</p>
              <p className="text-xs font-semibold">{bill.pending
                ? (selected.date < today ? "Vencida" : "Em aberto") + " · " + money(bill.pending) : "Paga"}</p>
              <Link to="/planning" className="mt-2 inline-block text-xs font-semibold text-[#236344] underline">Ver cartões e faturas</Link>
            </div>
          ))}
          {!selected.entries.length && !selected.bills.size && <p className="py-5 text-center text-sm text-[#64756a]">Nenhum lançamento neste dia.</p>}
          <ul className="divide-y divide-[#ede7dc]">
            {selected.entries.map(item => {
              const income = item.type === "income";
              const state = income ? (item.date > today ? "Prevista" : "Recebida") : item.paid ? "Paga"
                : (item.due ?? item.date) < today ? "Vencida" : "Pendente";
              return (
                <li key={item.id} className="py-3 text-sm wrap-anywhere">
                  <div className="flex flex-wrap justify-between gap-x-2 font-semibold">
                    <span>{item.description}</span>
                    <span className={income ? "flow-in" : "flow-out"}>{formatCurrency(item.amount)}</span>
                  </div>
                  <p className="mt-1 text-xs text-[#64756a]">
                    {[state, item.recurring && "Recorrente", item.card, item.due && "Fatura em " + shortDate(item.due)].filter(Boolean).join(" · ")}
                  </p>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>
      <p className="text-xs leading-relaxed text-[#64756a]">O calendário mostra o mês civil. As despesas aparecem na data de lançamento. Os avisos de fatura indicam o vencimento e ficam fora da soma de despesas.</p>
    </section>
  );
}
