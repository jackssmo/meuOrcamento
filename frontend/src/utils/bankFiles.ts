import Papa from "papaparse";
import type { Account, CardItem, Transaction, TransactionType } from "../types/models";

export interface BankRow {
  date: string; description: string; amount: number; type: TransactionType; category?: string;
  is_paid: boolean; account_id: number | null; card: string | null; reference: string | null;
  allowSimilar?: boolean;
}

export const labels = {
  date: "Data", description: "Descrição", amount: "Valor", type: "Tipo", category: "Categoria",
  account: "Conta", card: "Cartão", paid: "Pago", reference: "ID bancário", debit: "Débito", credit: "Crédito",
};
type Field = keyof typeof labels;
export type Mapping = Record<Field, number>;
export interface Sheet { name: string; columns: string[]; rows: string[][] }
const plain = (s: string) => s.trim().normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const aliases = {
  date: ["date","data","data lancamento","data de lancamento","dtposted","data da transacao"],
  description: ["descricao","description","historico","lancamento","memo","title","estabelecimento","nome","detalhes"],
  amount: ["valor","valor r","amount","valor da transacao","trnamt","valor brl"],
  type: ["tipo","type","natureza"], category: ["categoria","category"], account: ["conta","account"],
  card: ["cartao","card"], paid: ["pago","status","paid","situacao"], reference: ["fitid","id bancario","identificador","referencia"],
  debit: ["debito","debit","saida","debitos"], credit: ["credito","credit","entrada","creditos"],
};

export function guessColumns(columns: string[]): Mapping {
  const headers = columns.map(c => plain(c).replace(/[^a-z0-9]+/g, " ").trim());
  return Object.fromEntries(Object.entries(aliases).map(([key, options]) =>
    [key, headers.findIndex(h => options.includes(h))])) as Mapping;
}

function sheet(name: string, values: string[][]): Sheet {
  const start = values.findIndex(line => {
    const m = guessColumns(line);
    return m.date !== -1 && (m.amount !== -1 || m.debit !== -1 || m.credit !== -1);
  });
  const [columns, ...rows] = values.slice(Math.max(0, start));
  if (!columns || !rows.length) throw new Error("Não há lançamentos após o cabeçalho.");
  return { name, columns, rows };
}

function ofx(text: string) {
  const rows: string[][] = [];
  for (const block of text.split(/<STMTTRN\s*>/i).slice(1)) {
    const body = block.split(/<\/STMTTRN\s*>/i)[0];
    const tag = (key: string) => (body.match(new RegExp("<" + key + ">\\s*([^<\\r\\n]*)", "i"))?.[1] ?? "")
      .trim().replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"');
    const date = tag("DTPOSTED").slice(0,8);
    rows.push([date, tag("MEMO") || tag("NAME") || tag("PAYEE"), tag("TRNAMT"), tag("FITID")]);
  }
  if (!rows.length) throw new Error("Nenhuma transação OFX encontrada.");
  return { name: "OFX", columns: ["Data","Descrição","Valor","FITID"], rows };
}

export function parseText(text: string, format: string): Sheet {
  if (format === "ofx" || /<OFX>/i.test(text)) return ofx(text);
  const result = Papa.parse<string[]>(text.replace(/^sep=.\r?\n/i, ""), {
    skipEmptyLines: "greedy", delimitersToGuess: [";", ",", "\t", "|"],
  });
  if (result.errors.length) throw new Error("CSV inválido. Verifique separadores, aspas e cabeçalho.");
  return sheet("CSV", result.data);
}

export async function readBankFile(file: File): Promise<Sheet[]> {
  if (file.size > 10 * 1024 * 1024) throw new Error("Escolha um arquivo de até 10 MB.");
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const bytes = await file.arrayBuffer();
  if (ext === "xls" || ext === "xlsx") {
    const xlsx = await import("@e965/xlsx");
    const book = xlsx.read(bytes, { type: "array", cellFormula: false, cellHTML: false, cellDates: true, sheetRows: 5002 });
    const sheets: Sheet[] = [];
    for (const name of book.SheetNames) {
      const tab = book.Sheets[name];
      if (!tab["!ref"]) continue;
      const range = xlsx.utils.decode_range(tab["!fullref"] ?? tab["!ref"]);
      if (range.e.r > 5000 || range.e.c > 255) throw new Error("Divida a planilha em até 5.000 lançamentos e 256 colunas.");
      const raw = xlsx.utils.sheet_to_json<unknown[]>(tab, { header: 1, blankrows: true, raw: true, defval: "" });
      if (raw.length < 2) continue;
      const lines = raw.map(line => line.map(v => {
        if (v instanceof Date) {
          return [v.getFullYear(), String(v.getMonth()+1).padStart(2,"0"), String(v.getDate()).padStart(2,"0")].join("-");
        }
        return String(v ?? "");
      }));
      const nonempty = lines.filter(line => line.some(cell => cell.trim()));
      if (nonempty.length > 1) sheets.push(sheet(name, nonempty));
    }
    if (!sheets.length) throw new Error("Não há planilhas com dados.");
    return sheets;
  }
  if (!["ofx","csv"].includes(ext)) throw new Error("Escolha CSV, OFX, XLS ou XLSX.");
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { text = new TextDecoder("windows-1252").decode(bytes); }
  return [parseText(text, ext)];
}

function isoDate(value: string) {
  const local = value.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  const iso = value.match(/^(\d{4})[-/]?(\d{2})[-/]?(\d{2})(?:[T ].*)?$/);
  const date = local ? [local[3],local[2].padStart(2,"0"),local[1].padStart(2,"0")].join("-")
    : iso ? iso.slice(1).join("-") : "";
  if (!date || date.startsWith("0000") || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date) {
    throw new Error("Data inválida");
  }
  return date;
}

function numberValue(input: string) {
  let value = input.replace(/R\$|\s/gi,"").replace(/^\((.+)\)$/,"-$1");
  if (/^[+-]?\d{1,3}(\.\d{3})+,\d{1,2}$/.test(value)) value = value.replace(/\./g, "");
  if (/^[+-]?\d{1,3}(,\d{3})+\.\d{1,2}$/.test(value)) value = value.replace(/,/g, "");
  if (!/^[+-]?\d+([.,]\d{1,2})?$/.test(value)) throw new Error("Valor inválido ou ambíguo");
  const n = Number(value.replace(",","."));
  if (Math.abs(n) > 9999999999.99) throw new Error("Valor acima do limite");
  return n;
}

export function convertRows(sheet: Sheet, mapping: Mapping, accounts: Account[], cards: CardItem[], account: string, invert: boolean) {
  const rows: BankRow[] = [];
  const errors: string[] = [];
  if (sheet.rows.length > 5000) throw new Error("Divida o arquivo em lotes de até 5.000 lançamentos.");
  sheet.rows.forEach((cells, index) => {
    const get = (field: Field) => (cells[mapping[field]] ?? "").trim();
    try {
      const date = isoDate(get("date"));
      const description = get("description");
      if (!description || description.length > 255) throw new Error("Descrição ausente ou longa demais");
      let n: number;
      if (mapping.amount >= 0) n = numberValue(get("amount"));
      else {
        const debit = get("debit") ? numberValue(get("debit")) : 0;
        const credit = get("credit") ? numberValue(get("credit")) : 0;
        if (credit && debit) throw new Error("Crédito e débito na mesma linha");
        n = Math.abs(credit) - Math.abs(debit);
      }
      if (!n) throw new Error("Valor zerado");
      const typeText = plain(get("type"));
      if (typeText) {
        if (["despesa","expense","d","debito","saida","debit"].includes(typeText)) n = -Math.abs(n);
        else if (["receita","income","c","credito","entrada","credit"].includes(typeText)) n = Math.abs(n);
        else throw new Error("Tipo desconhecido");
      }
      if (invert) n = -n;
      let account_id = Number(account) || null;
      if (account === "file" && get("account")) {
        const matches = accounts.filter(a => plain(a.name) === plain(get("account")));
        if (matches.length !== 1) throw new Error("Escolha a conta de destino");
        account_id = Number(matches[0].id);
      }
      const card = get("card") && n < 0 ? cards.find(c => plain(c.name) === plain(get("card")))?.name : null;
      if (card === undefined) throw new Error("Cartão não cadastrado");
      const paid = plain(get("paid"));
      const pending = ["pendente","nao","false","0","em aberto","pending"].includes(paid);
      if (paid && !pending && !["sim","true","1","pago","paga","recebido","recebida","paid"].includes(paid)) throw new Error("Pagamento desconhecido");
      if (get("category").length > 80 || get("reference").length > 180) throw new Error("Categoria ou ID muito longo");
      rows.push({ date,description,amount:Math.abs(n),type:n < 0 ? "expense" : "income", account_id, card,
        is_paid:n > 0 || !pending, reference:get("reference") || null, category:get("category").toLowerCase() || undefined });
    } catch (error) {
      errors.push("Linha " + (index + 2) + " · " + (error instanceof Error ? error.message : "Dados inválidos"));
    }
  });
  return { rows, errors };
}

export function transactionCsv(items: Transaction[]) {
  const safe = (value?: string | null) => (value ?? "").replace(/^(?=\s*[=+@\-\t\r])/,"'");
  const lines = items.map(t => [t.date?.slice(0,10) ?? "", safe(t.description),
    (Number(t.amount) * (t.type === "expense" ? -1 : 1)).toFixed(2).replace(".",","),
    t.type === "income" ? "Receita" : "Despesa", safe(t.category),safe(t.account_name), safe(t.card),
    t.type === "income" || t.is_paid ? "Sim" : "Não", safe(t.import_reference)]);
  return "\uFEFF" + Papa.unparse([["Data","Descrição","Valor","Tipo","Categoria","Conta","Cartão","Pago","ID bancário"], ...lines], { delimiter:";" });
}
