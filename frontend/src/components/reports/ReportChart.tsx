import { useState } from "react";
import { money, percent, savingsRate, type Bucket, type Report } from "../../utils/advancedReport";
import { displayName } from "../../utils/transactionDisplay";

const views = { flow: "Receitas e despesas", wealth: "Patrimônio", savings: "Economia", category: "Categorias" };
const axis = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
type View = keyof typeof views;

export function ReportChart({ report }: { report: Report }) {
  const [view, setView] = useState<View>("flow");
  const [category, setCategory] = useState("");
  const [selected, select] = useState(0);
  const { primary, comparison, categories } = report;
  const name = categories.find(c => c.name === category)?.name ?? categories[0]?.name;
  const flow = view === "flow";
  const format = view === "savings" ? percent : money;

  function metric(point?: Bucket) {
    if (!point) return null;
    if (view === "wealth") return point.wealth;
    if (view === "savings") return savingsRate(point);
    return point.categories.get(name) ?? 0;
  }

  const pairs = Array.from({ length: flow ? primary.points.length : Math.max(primary.points.length, comparison.points.length) }, (_, i) => {
    const a = primary.points[i];
    const b = comparison.points[i];
    return {
      label: a?.label ?? b.label,
      labels: flow ? ["Receitas", "Despesas"] : [a?.label ?? "—", b?.label ?? "—"],
      values: flow ? [a.income, a.expense] : [metric(a), metric(b)],
    };
  });
  const active = pairs[Math.min(selected, pairs.length - 1)];
  const values = pairs.flatMap(pair => pair.values).filter(v => v !== null);
  const high = values.reduce((max, n) => Math.max(max, n), 0);
  const low = values.reduce((min, n) => Math.min(min, n), 0);
  const top = high || (low ? 0 : 100);
  const scale = (value: number) => 100 * (top - value) / (top - low);
  const tick = (v: number) => view === "savings" ? axis.format(v) + "%" : axis.format(v / 100);
  const series = flow ? ["Receitas", "Despesas"] : ["Principal", "Comparação"];

  return (
    <section className="report-panel space-y-4">
      <div className="report-header">
        <h2>{report.mode === "month" ? "Evolução diária" : "Evolução mensal"}</h2>
        <div className="report-switch" role="group" aria-label="Gráfico">
          {(Object.keys(views) as View[]).map(key => <button key={key} aria-pressed={view === key}
            onClick={() => { setView(key); select(0); }}>{views[key]}</button>)}
        </div>
      </div>
      {view === "category" && name && <label className="block max-w-xs">Categoria
        <select value={name} onChange={e => setCategory(e.target.value)}>
          {categories.map(c => <option key={c.name} value={c.name}>{displayName(c.name)}</option>)}
        </select>
      </label>}
      <div className="report-header report-legend">
        <div className="flex gap-4">{series.map((label, i) => <span key={label}><i className={i ? flow ? "outgoing" : "baseline" : ""} />{label}</span>)}</div>
        <span>{flow && "Período principal · "}{view === "savings" ? "Em %" : "Em R$"}</span>
      </div>
      {!values.length || (view === "category" && !name) ? <p className="report-note">Sem dados para este gráfico.</p> : <>
        <div className="report-plot">
          {[0, 1, 2, 3, 4].map(i => <span key={i} style={{ top: 25 * i + "%" }}>{tick(top - (top - low) * i / 4)}</span>)}
          <div className="report-bars" key={view}>
            <div style={{ minWidth: pairs.length * 54 }}>
              <i style={{ top: scale(0) + "%" }} />
              {pairs.map((pair, i) => (
                <button key={i} aria-pressed={active === pair} onClick={() => select(i)} onFocus={() => select(i)}
                  onPointerEnter={e => { if (e.pointerType === "mouse") select(i); }}
                  aria-label={pair.label + " · " + pair.values.map((v, j) => pair.labels[j] + " " + format(v)).join(", ")}>
                  {pair.values.map((v, j) => v !== null && v !== 0 && <i key={j} className={j ? flow ? "outgoing" : "baseline" : ""}
                    style={{ top: scale(Math.max(v, 0)) + "%", height: Math.abs(scale(v) - scale(0)) + "%", ...(j ? { left: "52%" } : { right: "52%" }) }} />)}
                  <span>{pair.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="report-selection" aria-live="polite">
          {flow && <strong>{active.label}</strong>}
          {active.values.map((v, j) => <span key={j}>{active.labels[j]} <b>{format(v)}</b></span>)}
        </div>
      </>}
      {view === "wealth" && <p className="report-note">Saldos iniciais e movimentações realizadas até hoje. O patrimônio segue a conta selecionada, independentemente do cartão. Transferências internas se anulam no total.</p>}
      {view === "savings" && <p className="report-note">A economia é a diferença entre receitas e despesas dividida pelas receitas. O traço indica ausência de receita.</p>}
      {!flow && <p className="report-note">Os períodos são comparados pela ordem dos {report.mode === "month" ? "dias" : "meses"}.</p>}
    </section>
  );
}
