import { useState } from "react";
import { formatCurrency, toCents } from "../../utils/formatters";
import { budgetChartDates, shortDate } from "../../utils/financialCycle";
import { useFinancial } from "../../hooks/useFinancial";

import type { DailyRow } from "../../types/models";

function cumulative(rows: DailyRow[], dates: string[]) {
  const cents = Array<number>(dates.length).fill(0);
  for (const row of rows) {
    const index = dates.indexOf(row.date.slice(0, 10));
    if (index >= 0) {
      cents[index] += toCents(row.total) * (row.type === "income" ? 1 : -1);
    }
  }
  let running = 0;
  return cents.map(value => {
    running += value;
    return running / 100;
  });
}

const axis = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });

export function DailyChart({ rows, previous, month, year }: {
  rows: DailyRow[];
  previous: DailyRow[];
  month: number;
  year: number;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const { cycleDay } = useFinancial();
  const dates = budgetChartDates(month, year, cycleDay);
  if (!rows.length) return <p className="desk-empty">Nenhuma movimentação neste mês.</p>;

  const days = dates.length;
  const values = cumulative(rows, dates);
  const compare = previous.length ? cumulative(previous, budgetChartDates(month - 1, year, cycleDay).slice(0, days)) : [];
  const min = Math.min(0, ...values, ...compare);
  const max = Math.max(0, ...values, ...compare) || (min === 0 ? 1 : 0);
  const top = max + (max - min) * 0.06;
  const x = (i: number) => 0.5 + 99 * i / (days - 1);
  const y = (value: number) => 99 - 98 * (value - min) / (top - min);
  const line = (points: number[]) => points.map((value, i) => x(i) + "," + y(value)).join(" ");
  const index = Math.min(hovered ?? days - 1, days - 1);
  const label = cycleDay === 1 ? "Dia " + (index + 1) : shortDate(dates[index]);
  const ticks = [0, 1, 2, 3, 4];

  return (
    <div className="day-chart">
      <div className="day-legend">
        <span>Mês selecionado</span>
        {compare.length > 0 && <span>Mês anterior</span>}
      </div>
      <div className="day-plot" onPointerLeave={event => { if (event.pointerType === "mouse") setHovered(null); }}
        onPointerMove={event => {
          const box = event.currentTarget.getBoundingClientRect();
          setHovered(Math.max(0, Math.round((event.clientX - box.left) / box.width * (days - 1))));
        }}>
        {ticks.map(tick => {
          const value = max - tick * (max - min) / 4;
          return <span key={tick} className="day-axis" style={{ top: y(value) + "%" }}>{axis.format(value)}</span>;
        })}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Saldo previsto acumulado diário em reais">
          <defs>
            <linearGradient id="balance-fill" x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="var(--moss-primary)" stopOpacity=".18" />
              <stop offset="1" stopColor="var(--moss-primary)" stopOpacity=".01" />
            </linearGradient>
          </defs>
          <polygon points={"0.5,100 " + line(values) + " 99.5,100"} fill="url(#balance-fill)" />
          {compare.length > 0 && <polyline points={line(compare)} stroke="#99a99f" strokeDasharray="5 4" />}
          <polyline points={line(values)} stroke="var(--moss-primary)" />
        </svg>
        {(cycleDay === 1 ? [1, 5, 10, 15, 20, 25, days] : [1, 8, 15, 22, days]).map(day => (
          <span key={day} className="day-tick" style={{ left: x(day - 1) + "%" }}>
            {cycleDay === 1 ? day : shortDate(dates[day - 1])}
          </span>
        ))}
        <span className="day-dot" style={{ left: x(index) + "%", top: y(values[index]) + "%" }} />
        <input type="range" aria-label="Consultar saldo por dia" min={1} max={days} value={index + 1}
          aria-valuetext={label + ", " + formatCurrency(values[index])}
          onChange={event => setHovered(Number(event.target.value) - 1)} />
      </div>
      <div className="day-caption">
        {label} · <strong>{formatCurrency(values[index])}</strong>
        {compare[index] !== undefined && <span>Anterior · {formatCurrency(compare[index])}</span>}
      </div>
    </div>
  );
}
