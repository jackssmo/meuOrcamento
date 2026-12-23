import {usePersonal} from "../../hooks/usePersonal";
import {useAuth} from "../../contexts/AuthContext";
import { useEffect, useRef, useState } from "react";
import { isAxiosError } from "axios";
import { X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useDataTools } from "../../hooks/useDataTools";
import { useGoals, useTimeline } from "../../hooks/useFinancialQueries";
import { api } from "../../services/api";
import { refreshAfterChange } from "../../services/financialCache";
import { displayName } from "../../utils/transactionDisplay";
import { financeToday, formatCurrency, formatDate, goalPlan } from "../../utils/formatters";
import { forecast } from "../../utils/timeline";
import { transactionCsv } from "../../utils/bankFiles";
import type { Transaction, TransactionPage } from "../../types/models";
import { FinancialRequestStatus } from "../ui/FinancialRequestStatus";
import { ImportPanel } from "./ImportPanel";
import type { Actions, ToolProps } from "./types";
import "./tools.css";

const tabs = { import: "Importar", history: "Histórico", export: "Exportar", batch: "Editar em lote",
  filters: "Filtros salvos", rules: "Regras", notices: "Notificações" };
type Tab = keyof typeof tabs;
const path = "/financial/tools";
const timestamp = new Intl.DateTimeFormat("pt-BR", { dateStyle:"short", timeStyle:"short", timeZone:"America/Sao_Paulo" });

function History({ data, run }: Actions) {
  const [undo, select] = useState("");
  return <div>
    <h3>Histórico de importações</h3>
    {!data.batches.length && <p>Nenhum arquivo importado.</p>}
    <ul className="tool-list">{data.batches.map(batch => <li key={batch.id}>
      <div className="min-w-0 flex-1"><b>{batch.filename}</b>
        <small>{timestamp.format(new Date(batch.created_at))} · {batch.imported} lançamento(s)</small></div>
      {batch.undone_at ? <span>Desfeito</span> : undo === batch.id ?
        <div className="tool-warning space-y-2">
          <p>Isso exclui os lançamentos restantes deste lote, inclusive os editados após a importação.</p>
          <div className="tool-actions">
            <button onClick={() => select("")}>Cancelar</button>
            <button onClick={() => run(async () => {
              const result = await api.delete(path + "/imports/" + batch.id);
              return "Importação desfeita. " + result.data.removed + " lançamento(s) removido(s).";
            }, "transactions")}>Confirmar reversão</button>
          </div>
        </div> : <button onClick={() => select(batch.id)}>Desfazer</button>}
    </li>)}</ul>
  </div>;
}

function ExportPanel({ filters, run }: ToolProps & Actions) {
  const [all, setAll] = useState(false);
  function save(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "meu-orcamento-" + financeToday().iso + "-" + name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url),60000);
  }
  async function csv() {
    const items: Transaction[] = [];
    let page = 1;
    while (true) {
      const response = await api.get<TransactionPage>("/transactions",{ params:{ ...(all ? {} : filters),page,pageSize:100 } });
      items.push(...response.data.data);
      if (page >= response.data.pagination.totalPages) break;
      page++;
    }
    if (!items.length) throw new Error("Nenhum lançamento para exportar.");
    save(new Blob([transactionCsv(items)], {type:"text/csv;charset=utf-8"}),"extrato.csv");
    return items.length + " lançamento(s) exportado(s).";
  }
  return <div className="space-y-4">
    <h3>Exportar transações</h3>
    <label>Período<select value={all ? "all" : "filtered"} onChange={e => setAll(e.target.value === "all")}>
      <option value="filtered">Mês e filtros do extrato · todas as páginas</option>
      <option value="all">Todo o histórico e previsões cadastradas</option>
    </select></label>
    <button className="tool-primary" onClick={() => run(csv)}>Baixar CSV</button>
    <hr />
    <h3>Backup financeiro</h3>
    <p>Inclui transações, contas, transferências, cartões, categorias, metas, orçamentos, recorrências, importações e preferências financeiras. O arquivo JSON contém dados pessoais e não é criptografado. Guarde-o em local privado.</p>
    <button onClick={() => run(async () => {
      const {data} = await api.get<Blob>(path + "/backup",{ responseType:"blob" });
      save(data,"backup.json"); return "Backup gerado.";
    })}>Baixar backup JSON</button>
    <a href="/personal?area=backup">Revisar cópias e restaurar</a>
  </div>;
}

function Batch({ accounts, categories, items, run }: ToolProps & Actions) {
  const [ids, setIds] = useState<number[]>([]);
  const [category, setCategory] = useState("");
  const [account, setAccount] = useState("");
  const [payment, setPayment] = useState("");
  const incomes = items.some(t => ids.includes(Number(t.id)) && t.type === "income");
  const selected = items.filter(t => ids.includes(Number(t.id))).map(t => Number(t.id));
  return <div className="space-y-4">
    <h3>Editar lançamentos desta página</h3>
    <p>A edição afeta somente as ocorrências marcadas. Para alterar o pagamento, selecione apenas despesas.</p>
    <div className="grid gap-3 sm:grid-cols-3">
      <label>Categoria<select value={category} onChange={e => setCategory(e.target.value)}>
        <option value="">Manter</option>{categories.map(c => <option value={c} key={c}>{displayName(c)}</option>)}
      </select></label>
      <label>Conta<select value={account} onChange={e => setAccount(e.target.value)}>
        <option value="">Manter</option><option value="none">Sem conta</option>
        {accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select></label>
      <label>Pagamento<select value={payment} onChange={e => setPayment(e.target.value)}>
        <option value="">Manter</option><option value="yes">Pago</option><option value="no">Pendente</option>
      </select></label>
    </div>
    <label className="tool-check"><input type="checkbox" disabled={!items.length} checked={!!items.length && selected.length === items.length}
      onChange={e => setIds(e.target.checked ? items.map(t => Number(t.id)) : [])} /> Selecionar página</label>
    <ul className="tool-list">{items.map(item => <li key={item.id}>
      <label className="tool-check flex-1"><input type="checkbox" checked={ids.includes(Number(item.id))}
        onChange={e => setIds(e.target.checked ? [...ids,Number(item.id)] : ids.filter(id => id !== Number(item.id)))} />
        <span>{item.description}<small>{formatDate(item.date)} · {displayName(item.category)} · {item.type === "income" ? "Receita" : "Despesa"}</small></span>
      </label>
      <strong>{formatCurrency(item.amount)}</strong>
    </li>)}</ul>
    {payment && incomes && <p className="tool-warning">Desmarque as receitas ou mantenha o pagamento.</p>}
    <button className="tool-primary" disabled={!selected.length || !(category || account || payment) || !!payment && incomes}
      onClick={() => run(async () => {
        const {data} = await api.patch(path+"/batch",{ids:selected, category:category || undefined,
          account_id: account === "none" ? null : account ? Number(account) : undefined,
          is_paid:payment ? payment === "yes" : undefined});
        setIds([]);
        return data.updated + " lançamento(s) atualizado(s).";
      },"transactions")}>Aplicar alterações ({selected.length})</button>
  </div>;
}

function Presets({ rules, cards, categories, filters, restore, data, run }: ToolProps & Actions & { rules:boolean }) {
  const resource = rules ? "rules" : "filters";
  const { month, year, ...criteria } = filters;
  return <div className="space-y-4">
    <h3>{rules ? "Categorização automática" : "Filtros do extrato"}</h3>
    <p>{rules ? "A descrição deve conter o texto escolhido. A regra mais específica tem prioridade sobre o histórico. Uma categoria informada no arquivo ou escolhida manualmente é preservada."
      : "Salve os filtros e o agrupamento aplicados em " + month + "/" + year + ". Ao reutilizar, o mês aberto será mantido."}</p>
    <form className="space-y-3" onSubmit={e => {
      e.preventDefault();
      const form = e.currentTarget;
      const fields = Object.fromEntries(new FormData(form));
      void run(async () => {
        await api.post(path+"/"+resource,rules ? fields : {name:fields.name,filters:criteria});
        form.reset();
        return rules ? "Regra salva." : "Filtro salvo.";
      },"tools");
    }}>
      {rules ? <>
        <label>Valor mínimo<input name="min" type="number" min="0" step=".01" /></label>
        <label>Valor máximo<input name="max" type="number" min="0" step=".01" /></label>
        <label>Cartão<select name="card"><option value="">Todos</option>{cards.map(c=><option key={c.id}>{c.name}</option>)}</select></label>
        <label>Descrição contém<input required name="pattern" maxLength={120} placeholder="Ex. Mercado Central" /></label>
        <div className="grid grid-cols-2 gap-2">
          <label>Tipo<select name="kind"><option value="both">Ambos</option><option value="expense">Despesa</option><option value="income">Receita</option></select></label>
          <label>Categoria<select required name="category"><option value="">Selecione</option>{categories.map(c => <option key={c} value={c}>{displayName(c)}</option>)}</select></label>
        </div>
      </> : <label>Nome do filtro<input required name="name" maxLength={80} placeholder="Compras pendentes" /></label>}
      <p>{rules ? "Repetir texto e tipo atualiza a regra." : "Repetir um nome atualiza o filtro salvo."}</p>
      {rules && !categories.length && <p>Cadastre uma categoria em Ajustes → Categorias para criar sua primeira regra.</p>}
      <button className="tool-primary" disabled={rules && !categories.length}>{rules ? "Salvar regra" : "Salvar filtro"}</button>
    </form>
    <ul className="tool-list">{(rules ? data.rules : data.filters).map(row => <li key={row.id}>
      {"pattern" in row ? <span className="flex-1">{row.pattern}<small>{{both:"Ambos",expense:"Despesa",income:"Receita"}[row.kind]} · {displayName(row.category)} {row.card} {row.min_amount!=null&&" · De "+formatCurrency(Number(row.min_amount))} {row.max_amount!=null&&" até "+formatCurrency(Number(row.max_amount))}</small></span> :
        <><span className="flex-1">{row.name}</span><button onClick={() => restore(row.filters)}>Usar filtro</button></>}
      <button onClick={() => run(async () => {
        await api.delete(path+"/"+resource+"/"+row.id); return rules ? "Regra excluída." : "Filtro excluído.";
      },"tools")}>Excluir</button>
    </li>)}</ul>
  </div>;
}

function Notices({ data, run }: Actions) {
  const {user}=useAuth();
  const pref="notices-"+user?.id;
  const [muted,mute]=useState<string[]>(()=>JSON.parse(localStorage.getItem(pref)??"[]"));
  const personal=usePersonal();
  const timeline = useTimeline();
  const goals = useGoals();
  if (!timeline.data || !goals.data || timeline.isError || goals.isError) return <FinancialRequestStatus queries={[timeline,goals]} />;
  const { today } = timeline.data;
  const projection = forecast(timeline.data,30);
  const all = projection.days.slice(0,8).flatMap(day => day.items.filter(i => i.cents < 0 && !i.confirmed).map(i => ({
    key:["due", i.date, i.sourceId, i.cents,i.date < today ? "late" : i.date === today ? "today" : "soon"].join("|"),
    title:i.label, message:(i.date < today ? "Vencida" : i.date === today ? "Vence hoje" : "Vence em breve") + " · " + formatDate(i.date) + " · " + formatCurrency(-i.cents/100),
  })));
  if (projection.firstNegative >= 0) {
    const day = projection.days[projection.firstNegative];
    all.unshift({key:"negative:"+day.date+":"+day.balance,title:"Saldo negativo previsto",message:formatDate(day.date)+" · "+formatCurrency(day.balance/100)});
  }
  for (const goal of goals.data) {
    const plan = goalPlan(goal.current_amount,goal.target_amount,goal.deadline,today);
    if (plan.status !== "active") all.push({key:["goal",goal.id,plan.status,goal.deadline,goal.completed_at].join("|"),
      title:goal.name,message:plan.status === "completed" ? "Meta concluída" : "Meta atrasada · Faltam "+formatCurrency(plan.remaining)});
  }
  for (const b of data.batches) all.push({key:"batch:"+b.id+":"+!!b.undone_at,title:b.filename,
    message:(b.undone_at ? "Importação desfeita" : "Importação confirmada")+" · "+timestamp.format(new Date(b.undone_at ?? b.created_at))});
  for(const t of personal.data?.expected??[]) if(t.date<=today)all.push({key:"income:"+t.id+t.month,title:t.description,message:"Confirmar recebimento em Meu planejamento · "+formatDate(t.date)});
  const notices=all.filter(n=>!muted.some(key=>n.key.startsWith(key)));
  const seen = new Set(data.seen);
  const unread = notices.filter(n => !seen.has(n.key));
  function read(keys: string[]) {
    return run(async () => {
      for (let i=0;i<keys.length;i+=100) await api.post(path+"/read",keys.slice(i,i+100));
      return "";
    },"tools");
  }
  return <div className="space-y-3">
    <details><summary>Preferências de avisos neste dispositivo</summary>
    {Object.entries({due:"Vencimentos",negative:"Saldo negativo",income:"Recebimentos",goal:"Metas",batch:"Importações"}).map(([key,label])=>
    <label key={key} className="tool-check"><input type="checkbox" checked={!muted.includes(key)} onChange={e=>{
      const next=e.target.checked?muted.filter(k=>k!==key):[...muted,key];mute(next);localStorage.setItem(pref,JSON.stringify(next));
    }}/>{label}</label>)}</details>
    <h3>Central de notificações · {unread.length} não lida(s)</h3>
    <p>Vencimentos até os próximos sete dias, atrasos, risco de saldo negativo em 30 dias, metas e importações.</p>
    {!!unread.length && <button onClick={() => read(unread.map(n => n.key))}>Marcar todas como lidas</button>}
    {!notices.length && <p>Nenhum aviso no momento.</p>}
    <ul className="tool-list">{notices.map(n => <li key={n.key}>
      <div className="min-w-0 flex-1"><strong>{n.title}</strong><small>{n.message}</small></div>
      {seen.has(n.key) ? <span>Lida</span> : <button onClick={() => read([n.key])}>Marcar como lida</button>}
    </li>)}</ul>
  </div>;
}

export default function ToolsDialog(props: ToolProps & { initial:string; close:()=>void }) {
  const [tab, setTab] = useState<Tab>(Object.hasOwn(tabs,props.initial) ? props.initial as Tab : "import");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const tools = useDataTools();
  const client = useQueryClient();
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const run: Actions["run"] = async (work,change) => {
    if (busy) return false;
    setBusy(true); setMessage(""); setError("");
    try {
      const result = await work();
      if (change) await refreshAfterChange(client,change);
      setMessage(result);
      return true;
    } catch (err) {
      setError(isAxiosError(err) ? err.response?.data?.error || "Falha na operação. Confira os dados e tente de novo." :
        err instanceof Error ? err.message : "Não foi possível concluir.");
      return false;
    } finally {
      setBusy(false);
      dialog.current?.scrollTo({top:0});
    }
  };
  const shared = tools.data && {data:tools.data, busy, run};
  return (
    <dialog className="tools-dialog" ref={dialog} aria-labelledby="tools-title" onCancel={e => { e.preventDefault(); if (!busy) props.close(); }}>
      <header><h2 id="tools-title">Ferramentas do extrato</h2>
        <button type="button" aria-label="Fechar ferramentas" disabled={busy} onClick={props.close}><X size={18} /></button></header>
      <fieldset disabled={busy}>
        <nav>{(Object.keys(tabs) as Tab[]).map(key => <button key={key} aria-pressed={key === tab}
          onClick={() => {setTab(key);setMessage("");setError("");}}>{tabs[key]}</button>)}</nav>
        {busy && <p role="status">Processando…</p>}
        {message && <p role="status" className="tool-success">{message}</p>}
        {error && <p role="alert" className="tool-warning">{error}</p>}
        {isAxiosError(tools.error) && tools.error.response?.status === 503 &&
          <p role="alert" className="tool-warning">{tools.error.response.data.error}</p>}
        {!shared || tools.isError ? <FinancialRequestStatus queries={[tools]} /> : <>
          {tab === "import" && <ImportPanel {...shared} {...props} complete={() => setTab("history")} />}
          {tab === "history" && <History {...shared} />}
          {tab === "export" && <ExportPanel {...shared} {...props} />}
          {tab === "batch" && <Batch {...shared} {...props} />}
          {(tab === "rules" || tab === "filters") && <Presets key={tab} {...props} {...shared} rules={tab === "rules"} />}
          {tab === "notices" && <Notices {...shared} />}
        </>}
      </fieldset>
    </dialog>
  );
}
