import { useState } from "react";
import toast from "react-hot-toast";
import { formatCurrency, formatDate } from "../../utils/formatters";
import { displayName } from "../../utils/transactionDisplay";
import { money, percent, rangeLabel, rateChange, saved, savingsRate, signedMoney, type Report } from "../../utils/advancedReport";
import { Button } from "../ui/Button";
import { ReportChart } from "./ReportChart";

function metricRows(report: Report) {
  const a = report.primary.total;
  const b = report.comparison.total;
  return [
    ["Receitas", money(a.income), money(b.income), signedMoney(a.income - b.income)],
    ["Despesas", money(a.expense), money(b.expense), signedMoney(a.expense - b.expense)],
    ["Resultado", money(saved(a)), money(saved(b)), signedMoney(saved(a) - saved(b))],
    ["Economia", percent(savingsRate(a)), percent(savingsRate(b)), rateChange(a, b)],
  ];
}

function Breakdown({ title, rows, category = false, accounts = false }: {
  title: string; rows: Report["categories"]; category?: boolean; accounts?: boolean;
}) {
  return (
    <section className="report-panel">
      <h2>{title}</h2>
      {!rows.length ? <p className="report-note mt-3">Sem lançamentos nos dois períodos.</p> :
        <div className="report-table">
          <table aria-label={title}>
            <thead><tr><th>{category ? "Categoria" : accounts ? "Conta" : "Cartão"}</th>
              {accounts && <th>Receitas</th>}<th>Despesas</th>
              {accounts && <th>Receitas comparadas</th>}<th>Despesas comparadas</th></tr></thead>
            <tbody>{rows.map((row, i) => <tr key={i}>
              <td>{category ? displayName(row.name) : row.name}</td>
              {accounts && <td>{money(row.primary.income)}</td>}<td>{money(row.primary.expense)}</td>
              {accounts && <td>{money(row.comparison.income)}</td>}<td>{money(row.comparison.expense)}</td>
            </tr>)}</tbody>
          </table>
        </div>}
    </section>
  );
}

export function ReportResults({ report, filters }: { report: Report; filters: string }) {
  const [busy, setBusy] = useState(false);
  const { primary, comparison, largest } = report;
  const [compare, setCompare] = useState(false);
  const summary = compare ? comparison : primary;
  async function download() {
    setBusy(true);
    try {
      const { exportReport } = await import("./reportPdf");
      await exportReport(report, filters);
    } catch {
      toast.error("Não foi possível gerar o PDF. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="report-header">
        <div className="min-w-0 wrap-anywhere">
          <h2>{rangeLabel(primary.range)}</h2>
          <p className="report-note">Comparação com {rangeLabel(comparison.range)}</p>
          <p className="report-note">{filters}</p>
        </div>
        <Button variant="outline" size="sm" isLoading={busy} onClick={download}>Exportar PDF</Button>
      </div>
      <dl className="report-stats">
        {metricRows(report).map(([title, value, other, delta]) => (
          <div key={title}><dt>{title}</dt><dd>{value}</dd><dd>Comparação · {other}</dd><dd>Diferença · {delta}</dd></div>
        ))}
      </dl>
      {!primary.total.income && !primary.total.expense &&
        <p role="status" className="report-note">Nenhum lançamento no período principal com estes filtros.</p>}
      <ReportChart report={report} />
      <section className="report-panel">
        <div className="report-header"><h2>{report.mode === "month" ? "Resumo diário" : "Resumo mensal"}</h2>
          <div className="report-switch" role="group" aria-label="Período do resumo">
            <button aria-pressed={!compare} onClick={() => setCompare(false)}>Principal</button>
            <button aria-pressed={compare} onClick={() => setCompare(true)}>Comparação</button>
          </div>
        </div>
        <p className="report-note mt-2">{rangeLabel(summary.range)} · Patrimônio financeiro de {money(summary.closing)}</p>
        <div className="report-table" key={String(compare)}>
          <table aria-label="Evolução financeira">
            <thead><tr><th>Período</th><th>Receitas</th><th>Despesas</th><th>Resultado</th><th>Economia</th><th>Patrimônio</th></tr></thead>
            <tbody>{summary.points.map(p => <tr key={p.start}>
              <td>{p.label}</td><td>{money(p.income)}</td><td>{money(p.expense)}</td><td>{money(saved(p))}</td>
              <td>{percent(savingsRate(p))}</td><td>{money(p.wealth)}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <p className="report-note mt-3">O patrimônio inclui saldos iniciais e movimentações realizadas até {formatDate(report.today)}. O filtro de cartão afeta os lançamentos. Os gastos usam a data da compra ou da parcela.</p>
      </section>
      <div className="report-pair">
        <Breakdown title="Despesas por categoria" rows={report.categories} category />
        <Breakdown title="Despesas por cartão" rows={report.cards} />
      </div>
      <Breakdown title="Movimentações por conta" rows={report.accounts} accounts />
      <section className="report-panel">
        <h2>10 maiores despesas</h2>
        {!largest.length ? <p className="report-note mt-3">Nenhuma despesa no período principal.</p> :
          <ol className="report-ranking">
            {largest.map((item, i) => (
              <li key={i}>
                <span>{i + 1}</span>
                <div><strong>{item.description}</strong>
                  <p className="report-note">{[formatDate(item.date), displayName(item.category), item.account, item.card,
                    !item.realized && "Prevista"].filter(Boolean).join(" · ")}</p>
                </div>
                <b>{formatCurrency(item.amount)}</b>
              </li>
            ))}
          </ol>}
      </section>
    </>
  );
}
