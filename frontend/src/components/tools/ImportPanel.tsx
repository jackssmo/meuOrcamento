import {useAuth} from "../../contexts/AuthContext";
import {useQuery} from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../../services/api";
import { sources, type Suggestion } from "../../hooks/useDataTools";
import { convertRows, guessColumns, labels, readBankFile, type BankRow, type Mapping, type Sheet } from "../../utils/bankFiles";
import { formatCurrency, formatDate, toCents } from "../../utils/formatters";
import { displayName } from "../../utils/transactionDisplay";
import type { Actions, ToolProps } from "./types";

type Reviewed = BankRow & Suggestion & { transfer:boolean; difference?:number; match?:number; candidates:{id:number;date:string;description:string;paid:boolean}[]; duplicate: "similar" | "reference" | null; selected: boolean };
type Preview = { id: string; rows: Reviewed[] };
const perPage = 25;

export function ImportPanel({ accounts, cards, categories, run, complete }: ToolProps & Actions & { complete: () => void }) {
  const {user}=useAuth();
  const offlineKey="offline-"+user?.id;
  const [drafts,setDrafts]=useState<BankRow[]>(()=>JSON.parse(localStorage.getItem(offlineKey)??"[]"));
  const feed=useQuery({queryKey:["bank-feed"],queryFn:async()=> (await api.get<{enabled:boolean;rows?:BankRow[]}>("/financial/tools/bank")).data});
  function prepare(rows:BankRow[],name:string){
    void run(async()=>{
      setFilename(name);setErrors([]);setSheet(undefined);
      const {data}=await api.post<Preview>("/financial/tools/preview",{rows});
      setPreview({id:data.id,rows:data.rows.map(r=>({...r,selected:!r.duplicate&&!r.candidates.length&&!r.transfer&&!r.difference}))});setPage(0);return "";
    });
  }
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [filename, setFilename] = useState("");
  const [sheet, setSheet] = useState<Sheet>();
  const [mapping, map] = useState<Mapping>();
  const [account, setAccount] = useState("file");
  const [invoice,setInvoice]=useState("");
  const [invert, setInvert] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [preview, setPreview] = useState<Preview>();
  const [page, setPage] = useState(0);

  function chooseSheet(tab: Sheet) {
    setSheet(tab);
    map(guessColumns(tab.columns));
    setErrors([]);
  }
  function load(file: File) {
    setPreview(undefined);
    setSheet(undefined);
    setErrors([]);
    setInvert(false);
    void run(async () => {
      const tabs = await readBankFile(file);
      setSheets(tabs);
      chooseSheet(tabs[0]);
      setFilename(file.name);
      return "";
    });
  }
  function review() {
    if (!sheet || !mapping) return;
    void run(async () => {
      const parsed = convertRows(sheet, mapping, accounts, cards, account, invert);
      setErrors(parsed.errors);
      if (parsed.rows.length) {
        const { data } = await api.post<Preview>("/financial/tools/preview", { rows: parsed.rows.map(r=>invoice&&r.type==="expense"?{...r,card:invoice,is_paid:false}:r) });
        setPreview({ id:data.id, rows:data.rows.map(r => ({ ...r, selected: !r.duplicate && !r.candidates.length && !r.transfer && !r.difference })) });
        setPage(0);
      }
      return "";
    });
  }

  const problems = errors.length > 0 && <details className="tool-warning">
    <summary>{errors.length} linha(s) inválida(s) ficarão de fora</summary>
    <ul>{errors.map(e => <li key={e}>{e}</li>)}</ul>
  </details>;

  if (!preview) return (
    <div className="space-y-4">
      {drafts.length>0&&<><button onClick={()=>prepare(drafts,"Rascunhos offline")}>Revisar {drafts.length} rascunhos offline</button>
      <button onClick={()=>{if(confirm("Apagar todos os rascunhos deste dispositivo?")){localStorage.removeItem(offlineKey);setDrafts([]);}}}>Descartar rascunhos</button></>}
      {feed.isError&&<p>Feed bancário indisponível. Você pode importar por arquivo.</p>}
      {feed.data?.enabled&&<button disabled={!feed.data.rows?.length} onClick={()=>prepare(feed.data?.rows??[],"Pluggy · 30 dias")}>Revisar Pluggy · {feed.data.rows?.length} lançamentos</button>}
      <p>Escolha um extrato de até 10 MB com até 5.000 lançamentos. Os arquivos CSV e Excel precisam de cabeçalho. Use datas em DD/MM/AAAA ou AAAA-MM-DD.</p>
      <label>Arquivo CSV, OFX ou Excel
        <input type="file" accept=".csv,.ofx,.xls,.xlsx" onChange={e => {
          const file = e.target.files?.[0]; if (file) load(file); e.target.value = "";
        }} />
      </label>
      {sheet && mapping && <>
        <h3>{filename} · {sheet.rows.length} linha(s)</h3>
        {sheets.length > 1 && <label>Planilha<select value={sheets.indexOf(sheet)} onChange={e => chooseSheet(sheets[Number(e.target.value)])}>
          {sheets.map((tab,i) => <option key={i} value={i}>{tab.name}</option>)}
        </select></label>}
        <label>Conta de destino<select value={account} onChange={e => setAccount(e.target.value)}>
          <option value="file">Usar coluna do arquivo, se houver</option><option value="">Sem conta</option>
          {accounts.map(a => <option value={a.id} key={a.id}>{a.name}</option>)}
        </select></label>
        <label>Origem do arquivo<select value={invoice} onChange={e=>setInvoice(e.target.value)}>
          <option value="">Extrato bancário ou cartão indicado por linha</option>
          {cards.map(c=><option key={c.id} value={c.name}>Fatura de {c.name}</option>)}
        </select></label>
        {invoice && <p>Novas compras entrarão pendentes neste cartão. Revise os sinais e ignore pagamentos da própria fatura.</p>}
        <p>Confira as colunas. Use valor com sinal ou débito e crédito separados. Despesas sem indicação de pagamento entram como pagas.</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {(Object.keys(labels) as (keyof Mapping)[]).map(field => (
            <label key={field}>{labels[field]}
              <select value={mapping[field]} onChange={e => map({ ...mapping, [field]:Number(e.target.value) })}>
                <option value={-1}>Ignorar</option>
                {sheet.columns.map((name,i) => <option key={i} value={i}>{name || "Coluna " + (i+1)}</option>)}
              </select>
            </label>
          ))}
        </div>
        <label className="tool-check"><input type="checkbox" checked={invert} onChange={e => setInvert(e.target.checked)} /> Inverter receitas e despesas</label>
        {problems}
        <button className="tool-primary" onClick={review}>Visualizar importação</button>
      </>}
    </div>
  );

  const selected = preview.rows.filter(row => row.selected);
  const total = selected.reduce((sum,r) => sum + (r.type === "expense" ? -1 : 1) * toCents(r.amount), 0);
  const duplicates = preview.rows.filter(r => r.duplicate).length;
  const options = [...new Set([...categories, ...preview.rows.map(row => row.category.trim()).filter(Boolean)])];
  const missing = selected.filter(row => !row.match && !row.category.trim()).length;
  function change(index: number, update: Partial<Reviewed>) {
    setPreview(old => old && ({...old,rows:old.rows.map((r,i) => index === i ? {...r,...update} : r)}));
  }
  async function commit() {
    if (!preview || !selected.length || missing) return;
    const ok = await run(async () => {
      const rows = selected.map(row => ({ ...row, category: row.category.trim() || undefined, allowSimilar:row.duplicate === "similar" }));
      const result = await api.post("/financial/tools/imports",{ id:preview.id, filename, rows });
      return result.data.imported + " lançamento(s) importado(s).";
    },"transactions");
    if (ok) {
      const refs=new Set(selected.map(t=>t.reference));
      if(selected.some(t=>t.reference?.startsWith("offline:"))){
        const current:BankRow[]=JSON.parse(localStorage.getItem(offlineKey)??"[]");
        localStorage.setItem(offlineKey,JSON.stringify(current.filter(t=>!refs.has(t.reference))));
      }
      complete();
    }
  }

  return (
    <div className="space-y-4">
      <h3>Prévia · {filename}</h3>
      <p>{selected.length} de {preview.rows.length} selecionados · Resultado de {formatCurrency(total/100)}</p>
      {problems}
      <datalist id="import-categories">
        {options.map(c => <option key={c} value={c}>{displayName(c)}</option>)}
      </datalist>
      {missing > 0 && <p className="tool-warning">Faltam categorias em {missing} lançamento(s). Digite um nome ou escolha uma categoria da lista.</p>}
      {duplicates > 0 && <p className="tool-warning">{duplicates} possível(is) duplicidade(s) desmarcada(s) por padrão. Se duas compras iguais forem legítimas, marque a semelhante. IDs bancários repetidos ficam bloqueados.</p>}
      <div className="tool-actions">
        <button onClick={() => setPreview(undefined)}>Revisar colunas</button>
        <button onClick={() => setPreview({...preview,rows:preview.rows.map(r => ({...r,selected:false}))})}>Desmarcar tudo</button>
        <button onClick={() => setPreview({...preview,rows:preview.rows.map(r => ({...r,selected:!r.duplicate&&!r.candidates.length&&!r.transfer}))})}>Selecionar novas</button>
      </div>
      <ul className="tool-list">
        {preview.rows.slice(page*perPage,(page+1)*perPage).map((row,i) => {
          const index = page*perPage+i;
          const income = row.type === "income";
          return <li key={index}>
            <label className="tool-check flex-1">
              <input type="checkbox" checked={row.selected} disabled={row.duplicate === "reference"}
                onChange={e => change(index,{selected:e.target.checked})} />
              <span>{row.description}
                <small>{[formatDate(row.date), accounts.find(a => Number(a.id) === row.account_id)?.name ?? "Sem conta",row.card, !income && (row.is_paid ? "Paga" : "Pendente")].filter(Boolean).join(" · ")}</small>
                {row.duplicate && <strong className="text-[#a05510]">{row.duplicate === "reference" ? "ID repetido" : "Semelhante"}</strong>}
              </span>
            </label>
            <strong className={income ? "text-[#236344]" : "text-[#a13833]"}>{income ? "+" : "−"}{formatCurrency(row.amount)}</strong>
            {row.difference!=null&&<strong>Valor divergente · mesmo nome e dia no sistema por {formatCurrency(Number(row.difference))}. Confira antes de importar.</strong>}
            {row.transfer && <strong>Possível transferência entre suas contas. Confira antes de importar.</strong>}
            {!!row.candidates.length && row.duplicate!=="reference" && <label className="w-full">Mesmo valor em até três dias
              <select value={row.match??""} onChange={e=>change(index,{match:Number(e.target.value)||undefined,selected:true})}>
                <option value="">Importar separadamente se marcado</option>
                {row.candidates.map(c=><option key={c.id} value={c.id}>Vincular a {c.description} · {formatDate(c.date)} · {c.paid?"pago":"pendente"}</option>)}
              </select>
              Ao vincular, preservamos a compra e a categoria originais.
            </label>}
            {!row.match && <label className="w-full sm:w-44">{sources[row.source]}
              <input aria-label={"Categoria de " + row.description} value={row.category} list="import-categories"
                placeholder="Digite ou escolha" maxLength={80}
                onChange={e => change(index,{category:e.target.value,source:"manual"})} />
            </label>}
          </li>;
        })}
      </ul>
      {preview.rows.length > perPage && <div className="tool-actions">
        <button disabled={!page} onClick={() => setPage(page-1)}>Anterior</button>
        <span>{page+1} de {Math.ceil(preview.rows.length/perPage)}</span>
        <button disabled={(page+1)*perPage >= preview.rows.length} onClick={() => setPage(page+1)}>Próxima</button>
      </div>}
      <button className="tool-primary" disabled={!selected.length || missing > 0} onClick={commit}>Confirmar importação ({selected.length})</button>
    </div>
  );
}
