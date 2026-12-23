import {useAuth} from "../contexts/AuthContext";
import { useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, SlidersHorizontal } from "lucide-react";
import { useFinancial } from "../hooks/useFinancial";
import { useAccounts, useAdvancedReport } from "../hooks/useFinancialQueries";
import { Button } from "../components/ui/Button";
import { FinancialRequestStatus } from "../components/ui/FinancialRequestStatus";
import { ReportResults } from "../components/reports/ReportResults";
import { LAST_WEEKDAY } from "../utils/financialCycle";
import { buildReport, comparisonRange, presetRange, type Mode, type ReportParams } from "../utils/advancedReport";
import "../components/reports/reports.css";

const modes = { year: "Anos", month: "Meses", custom: "Personalizado" };
const monthText = (year: number, month: number) => String(year).padStart(4, "0") + "-" + String(month).padStart(2, "0");

function ranges(first: string, second: string, cycle: number) {
  const a = presetRange(first, cycle);
  const b = presetRange(second, cycle);
  return { ...a, compareStart: b.start, compareEnd: b.end };
}

export default function Reports() {
  const { selectedYear: year, selectedMonth: month, cycleDay } = useFinancial();
  const previous = Math.max(1, year - 1);
  const [mode, setMode] = useState<Mode>("year");
  const [applied, apply] = useState<{ mode: Mode; params: ReportParams }>(() => ({
    mode: "year", params: { ...ranges(String(year), String(previous), cycleDay), scope: "realized" },
  }));
  const {user}=useAuth();
  const storage="reports-"+user?.id;
  const [saved,save]=useState<{name:string;options:typeof applied;fields:Record<string,string>}[]>(()=>JSON.parse(localStorage.getItem(storage)??"[]"));
  function persist(next:typeof saved){save(next);localStorage.setItem(storage,JSON.stringify(next));}
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const accounts = useAccounts();
  const paydayBudget = cycleDay === LAST_WEEKDAY && applied.mode !== "custom";
  const query = useAdvancedReport(paydayBudget ? { ...applied.params, basis: "budget" } : applied.params);
  const report = useMemo(() => query.data && buildReport(query.data, applied.params, applied.mode, cycleDay),
    [query.data, applied, cycleDay]);
  const current = applied.params;
  const accountName = current.account === "none" ? "Sem conta" : current.account
    ? accounts.data?.find(a => String(a.id) === current.account)?.name ?? "Conta selecionada" : "Todas as contas";
  const filters = [accountName, current.card === undefined ? "Todos os cartões" : current.card || "Sem cartão",
    current.scope === "all" ? "Todos os lançamentos" : "Somente realizados",
    paydayBudget && "Receitas do fim do mês entram no orçamento seguinte a partir do último dia útil",
  ].filter(Boolean).join(" · ");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? "");
    if (mode === "month" && ["first", "second"].some(key => !/^\d{4}-(0[1-9]|1[0-2])$/.test(value(key)))) {
      return setError("Informe os dois meses no formato AAAA-MM.");
    }
    const periods = mode === "custom" ? {
      start: value("start"), end: value("end"), compareStart: value("compareStart"), compareEnd: value("compareEnd"),
    } : ranges(value("first"), value("second"), cycleDay);
    if (periods.start > periods.end || periods.compareStart > periods.compareEnd) {
      return setError("A data inicial deve ser anterior ou igual à final em cada período.");
    }
    const card = value("card");
    apply({ mode, params: {
      ...periods, scope: value("scope") === "all" ? "all" : "realized",
      account: value("account") || undefined, card: card ? card.slice(1) : undefined,
    } });
    setError("");
    setDirty(false);
  }

  return (
    <div className="reports-page space-y-4">
      <Link to="/dashboard" className="inline-flex items-center text-sm font-semibold text-[#236344] md:hidden">
        <ChevronLeft size={16} /> Visão geral
      </Link>
      {saved.length > 0 && <details className="report-panel"><summary>Comparações salvas neste dispositivo ({saved.length})</summary>
      {saved.map(s=><div key={s.name} className="flex gap-4 py-2"><button onClick={()=>{
        const { mode, params } = s.options;
        setMode(mode);
        apply({ mode, params: mode === "custom" ? params : { ...params, ...ranges(s.fields.first, s.fields.second, cycleDay) } });
        setDirty(false);
        setError("");
        requestAnimationFrame(()=>{const f=document.querySelector<HTMLFormElement>("#comparison");if(f)for(const [key,value] of Object.entries(s.fields)){
          const input=f.elements.namedItem(key);if(input instanceof HTMLInputElement||input instanceof HTMLSelectElement)input.value=value;
        }});
      }}>{s.name} · Abrir</button><button onClick={()=>persist(saved.filter(v=>v.name!==s.name))}>Excluir</button></div>)}</details>}
      <form id="comparison" className="report-panel space-y-4" onSubmit={submit} onChange={() => { setDirty(true); setError(""); }}>
        <div className="report-header">
          <h2 className="inline-flex items-center gap-2"><SlidersHorizontal size={17} /> Comparar períodos</h2>
          <div className="report-switch" role="group" aria-label="Comparar por">
            {(Object.keys(modes) as Mode[]).map(key => <button type="button" key={key} aria-pressed={mode === key}
              onClick={() => { if (key !== mode) { setDirty(true); setError(""); setMode(key); } }}>
              {modes[key]}
            </button>)}
          </div>
        </div>
        <div className="report-fields" key={mode}>
          {mode === "custom" ? [current, comparisonRange(current)].map((range, i) => (
            <fieldset key={i}>
              <legend>{i ? "Comparação" : "Período principal"}</legend>
              <div className="grid grid-cols-2 gap-2">
                <input type="date" aria-label={i ? "Início da comparação" : "Início principal"} required max="9999-12-31"
                  name={i ? "compareStart" : "start"} defaultValue={range.start} />
                <input type="date" aria-label={i ? "Fim da comparação" : "Fim principal"} required max="9999-12-31"
                  name={i ? "compareEnd" : "end"} defaultValue={range.end} />
              </div>
            </fieldset>
          )) : ["first", "second"].map((name, i) => (
            <label key={name}>{i ? "Comparar com" : "Período principal"}
              {mode === "year" ? <input type="number" name={name} min="1" max="9999" required defaultValue={i ? previous : year} /> :
                <input type="month" name={name} min="0001-01" max="9999-12" required defaultValue={i
                  ? monthText(month === 1 ? previous : year, month === 1 ? 12 : month - 1) : monthText(year, month)} />}
            </label>
          ))}
        </div>
        <div className="report-fields report-options">
          <label>Conta
            <select name="account">
              <option value="">Todas as contas</option>
              <option value="none">Sem conta</option>
              {accounts.data?.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
          <label>Cartão
            <select name="card">
              <option value="">Todos os cartões</option>
              <option value="#">Sem cartão</option>
              {(query.data?.cards ?? (current.card ? [current.card] : [])).map(c => <option key={c} value={"#" + c}>{c}</option>)}
            </select>
          </label>
          <label>Lançamentos
            <select name="scope">
              <option value="realized">Somente realizados</option>
              <option value="all">Incluir pendentes e futuros</option>
            </select>
          </label>
          <Button size="sm" type="submit">Aplicar filtros</Button>
          <button type="button" disabled={dirty} onClick={e=>{
            const name=prompt("Nome da comparação")?.trim();if(!name||!e.currentTarget.form)return;
            const fields=Object.fromEntries(new FormData(e.currentTarget.form)) as Record<string,string>;
            persist([...saved.filter(v=>v.name!==name),{name,options:applied,fields}]);
          }}>Salvar comparação</button>
        </div>
        {error ? <p role="alert" className="text-sm text-[#a13833]">{error}</p> :
          dirty && <p className="report-note">Aplique os filtros para atualizar o relatório e o PDF.</p>}
      </form>
      {!report || query.isError || !accounts.data || accounts.isError ?
        <FinancialRequestStatus queries={[query, accounts]} /> :
        <ReportResults key={JSON.stringify(applied)} report={report} filters={filters} />}
    </div>
  );
}
