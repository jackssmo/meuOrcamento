import { useMemo, useRef, useState } from "react";
import { AlertCircle, Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { useTimeline } from "../../hooks/useFinancialQueries";
import { forecast, type Commitment, type ForecastDay, type Horizon, type Timeline } from "../../utils/timeline";
import { formatCurrency, formatDate } from "../../utils/formatters";
import { shortDate } from "../../utils/financialCycle";
import { Card } from "../ui/Card";
import { FinancialRequestStatus } from "../ui/FinancialRequestStatus";
import "./timeline.css";

const axis = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const money = (cents: number) => formatCurrency(cents / 100);
const periods: Horizon[] = [30, 60, 90, "year"];

function BalancePlot({ days, index, select }: {
  days: ForecastDay[]; index: number; select: (index: number) => void;
}) {
  const values = days.flatMap(d => [d.confirmed, d.balance]);
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values) || (low ? 0 : 100);
  const x = (i: number) => 100 * i / (days.length - 1);
  const y = (cents: number) => 100 * (high - cents) / (high - low);
  const line = (key: "balance" | "confirmed") => days.map((d, i) => x(i) + "," + y(d[key])).join(" ");
  const day = days[index];
  const tick = (value: number) => axis.format(value / 100);
  return (
    <div>
      <div className="balance-chart">
        <span className="top-0">{tick(high)}</span>
        <span className="top-1/2">{tick((high + low) / 2)}</span>
        <span className="top-full">{tick(low)}</span>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="cash-line" x1="0" y1="0" x2="0" y2="100%" gradientUnits="userSpaceOnUse">
              <stop offset={y(0) + "%"} stopColor="#236344" />
              <stop offset={y(0) + "%"} stopColor="#b33a3a" />
            </linearGradient>
          </defs>
          <rect y={y(0)} width="100" height={100 - y(0)} fill="#fdf1ef" />
          {[0, 50, 100].map(t => <line key={t} x2="100" y1={t} y2={t} stroke="#ede7dc" />)}
          <line x2="100" y1={y(0)} y2={y(0)} stroke="#c9bcae" />
          <polyline points={line("confirmed")} stroke="#617798" strokeWidth="2" strokeDasharray="5 4" />
          <polyline points={line("balance")} stroke="url(#cash-line)" strokeWidth="2.5" />
          <line x1={x(index)} x2={x(index)} y2="100" stroke="#64756a" strokeDasharray="3 3" />
        </svg>
        <i style={{ left: x(index) + "%", top: y(day.balance) + "%", background: day.balance < 0 ? "#b33a3a" : "#236344" }} />
        <input type="range" aria-label="Dia da projeção" min={0} max={days.length - 1} value={index}
          aria-valuetext={formatDate(day.date) + ", saldo projetado " + money(day.balance)}
          onChange={e => select(e.currentTarget.valueAsNumber)} />
      </div>
      <div className="ml-14 flex justify-between text-xs text-[#64756a]">
        {[0, 1, 2, 3, 4].map(n => <span key={n}>{shortDate(days[Math.round(n * (days.length - 1) / 4)].date)}</span>)}
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#f9f7f2] p-3 text-sm">
        <div className="flex items-center gap-2">
          <button className="p-2 disabled:opacity-30" aria-label="Dia anterior" disabled={!index} onClick={() => select(index - 1)}><ChevronLeft size={17} /></button>
          <strong>{formatDate(day.date)}</strong>
          <button className="p-2 disabled:opacity-30" aria-label="Próximo dia" disabled={index === days.length - 1} onClick={() => select(index + 1)}><ChevronRight size={17} /></button>
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-1" aria-live="polite">
          <span>Confirmado <b className="text-[#4b6385]">{money(day.confirmed)}</b></span>
          <span>Projetado <b className={day.balance < 0 ? "flow-out" : "flow-in"}>{money(day.balance)}</b></span>
        </div>
      </div>
    </div>
  );
}

function Movement({ item, today }: { item: Commitment; today: string }) {
  const overdue = item.date < today;
  return (
    <li className="flex flex-wrap items-start justify-between gap-1 py-2.5 text-sm">
      <div className="min-w-0 flex-1 basis-32 wrap-anywhere">
        <strong className="font-semibold">{item.label}</strong>
        <p className="text-xs text-[#64756a]">
          {overdue ? "Vencida em " + formatDate(item.date) : item.confirmed ? "Confirmada" : "Prevista"}
          {item.recurring && " · Recorrente"}
        </p>
        {item.purchases && <details className="mt-1 text-xs text-[#52655a]">
          <summary className="cursor-pointer">Itens da fatura ({item.purchases.length})</summary>
          {item.purchases.map(p => <p key={p.id} className="mt-1">{shortDate(p.date)} · {p.description} · {formatCurrency(p.amount)}</p>)}
        </details>}
      </div>
      <strong className={item.cents > 0 ? "flow-in" : "flow-out"}>{item.cents > 0 ? "+" : ""}{money(item.cents)}</strong>
    </li>
  );
}

function Projection({ data }: { data: Timeline }) {
  const chart = useRef<HTMLDivElement>(null);
  const [period, setPeriod] = useState<Horizon>(30);
  const [selected, select] = useState<number | null>(null);
  const [onlySelected, filter] = useState(false);
  const { days, firstNegative, overdue, income, expense, confirmedOut } = useMemo(() => forecast(data, period), [data, period]);
  const end = days[days.length - 1];
  const index = Math.min(selected ?? days.length - 1, days.length - 1);
  const agenda = days.filter((day, i) => day.items.length > 0 && (!onlySelected || i === index));
  function inspect(i: number) {
    select(i);
    filter(true);
  }
  return (
    <section className="timeline space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flow-periods" role="group" aria-label="Período da previsão">
          {periods.map(p => <button key={p} aria-pressed={period === p}
            onClick={() => { setPeriod(p); select(null); filter(false); }}>
            {p === "year" ? "12 meses" : p + " dias"}
          </button>)}
        </div>
        <Link className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#236344]" to="/planning?tab=calendar">
          <Calendar size={16} /> Calendário
        </Link>
      </header>
      <dl className="flow-summary">
        <div><dt>Saldo atual</dt><dd>{formatCurrency(data.currentBalance ?? 0)}</dd>
          <small>Confirmado até {shortDate(data.today)}</small></div>
        <div><dt>Movimentações previstas</dt><dd className="flow-in">+{money(income)}</dd>
          <small className="flow-out">−{money(expense)} em despesas</small></div>
        <div><dt>Saldo em {formatDate(end.date)}</dt>
          <dd className={end.balance < 0 ? "flow-out" : "flow-in"}>{money(end.balance)}</dd>
          <small>Projeção no fim do período</small></div>
      </dl>
      {confirmedOut > 0 && <p className="text-sm">A projeção inclui {money(confirmedOut)} em despesas futuras já marcadas como pagas.</p>}
      {overdue > 0 && <p className="rounded-xl border border-[#eed9b7] bg-[#fff8ec] p-3 text-sm text-[#824609]">
        Há {money(overdue)} em despesas vencidas. A previsão considera o pagamento hoje.
      </p>}
      {firstNegative >= 0 && <button className="flex w-full items-center gap-2 rounded-xl border border-[#f1cdca] bg-[#fff3f2] p-3 text-left text-[#a13833]"
        onClick={() => {
          inspect(firstNegative);
          chart.current?.scrollIntoView({ block: "center" });
        }}>
        <AlertCircle size={18} className="shrink-0" />
        <span>Saldo negativo previsto em <b>{formatDate(days[firstNegative].date)}</b> · {money(days[firstNegative].balance)}. <u>Ver dia</u></span>
      </button>}
      <Card padding="sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold">Saldo por dia</h2>
          <div className="flex gap-3 text-xs text-[#64756a]">
            <span className="flex items-center gap-1"><i className="w-5 border-t-2 border-dashed border-[#617798]" />Confirmado</span>
            <span className="flex items-center gap-1"><i className="w-5 border-t-2 border-[#236344]" />Projetado</span>
          </div>
        </div>
        <div ref={chart}><BalancePlot days={days} index={index} select={inspect} /></div>
        <p className="mt-3 text-xs leading-relaxed text-[#64756a]">Toque no gráfico ou use as setas para explorar os dias. A linha confirmada considera o saldo atual e despesas já pagas com data futura. A projeção inclui também receitas futuras, pendências e faturas no vencimento.</p>
      </Card>
      <Card padding="sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold">Compromissos</h2>
          <div className="flow-periods">
            <button aria-pressed={!onlySelected} onClick={() => filter(false)}>Período todo</button>
            <button aria-pressed={onlySelected} onClick={() => filter(true)}>Dia {shortDate(days[index].date)}</button>
          </div>
        </div>
        {!agenda.length && <p className="py-4 text-sm text-[#64756a]">Nenhuma movimentação prevista {onlySelected ? "neste dia" : "neste período"}.</p>}
        {agenda.map(day => (
          <section key={day.date}>
            <h3 className="flex flex-wrap justify-between gap-1 rounded-lg bg-[#f8f6f1] px-2 py-2 text-xs font-semibold">
              <span>{formatDate(day.date)}</span>
              <span className={day.balance < 0 ? "flow-out" : ""}>Saldo projetado · {money(day.balance)}</span>
            </h3>
            <ul className="divide-y divide-[#ede7dc] px-2">
              {day.items.map((item, i) => <Movement key={i} item={item} today={data.today} />)}
            </ul>
          </section>
        ))}
      </Card>
    </section>
  );
}

export default function Forecast() {
  const query = useTimeline();
  if (!query.data || query.isError) return <FinancialRequestStatus queries={[query]} />;
  return <Projection key={query.data.today} data={query.data} />;
}
