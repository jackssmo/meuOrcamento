import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import db from '../config/db';
import type { BatchEdit, ImportRow } from '../validators/dataTools.schema';

type Connection = Pick<PoolClient, 'query'>;
const normalize = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase().replace(/\s+/g,' ');
const matchKey = (description: string, type: string) => type + ':' + normalize(description);
function fail(message: string) {
  return Object.assign(new Error(message), { statusCode: 409 });
}

export async function categorizer(user: number, connection: Connection = db) {
  const rules = await connection.query(
    'SELECT pattern, category, kind, min_amount,max_amount,card FROM category_rules WHERE user_id = $1 ORDER BY length(pattern) DESC, id DESC', [user]);
  const history = await connection.query(
    `SELECT description, type, category, COUNT(*) AS n, MAX(date) AS recent
     FROM transactions WHERE user_id = $1 AND NOT recurrence_hidden
       AND date <= (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date
     GROUP BY description, type, category ORDER BY n DESC, recent DESC, category`, [user]);
  const past = new Map<string, string>();
  const counts = new Map<string, Map<string, number>>();
  for (const item of history.rows) {
    const key = matchKey(item.description, item.type);
    const byCategory = counts.get(key) ?? new Map<string, number>();
    counts.set(key, byCategory);
    const score = (byCategory.get(item.category) ?? 0) + Number(item.n);
    byCategory.set(item.category, score);
    if (score > (byCategory.get(past.get(key) ?? '') ?? 0)) past.set(key, item.category);
  }
  const registered = await connection.query<{ name: string; type: string }>(
    'SELECT name, type FROM categories WHERE user_id = $1 ORDER BY id DESC', [user]);
  const keywords: [RegExp, string][] = [
    [/\b(supermercado|mercado|padaria|restaurante|ifood|lanchonete)\b/, 'alimentacao'],
    [/\b(uber|taxi|gasolina|combustivel|metro|estacionamento)\b/, 'transporte'],
    [/\b(farmacia|hospital|clinica|drogaria)\b/, 'saude'],
    [/\b(aluguel|condominio|energia|eletricidade)\b/, 'moradia'],
    [/\b(netflix|spotify|prime video)\b/, 'assinaturas'],
  ];
  return (description: string, type: string, amount?:number,card?:string|null) => {
    const label = normalize(description);
    const rule = rules.rows.find(r => (r.kind === 'both' || r.kind === type) && label.includes(normalize(r.pattern))
      && (!r.card||r.card===card) && (r.min_amount==null||(amount!==undefined&&amount>=Number(r.min_amount)))
      && (r.max_amount==null||(amount!==undefined&&amount<=Number(r.max_amount))));
    if (rule) return { category: String(rule.category), source: 'rule' };
    const previous = past.get(matchKey(description, type));
    if (previous) return { category: previous, source: 'history' };
    const keyword = type === 'expense' ? keywords.find(([re]) => re.test(label))?.[1]
      : /\b(salario|folha de pagamento)\b/.test(label) ? 'salario' : undefined;
    const match = keyword && registered.rows.find(c =>
      (c.type === 'both' || c.type === type) && normalize(c.name) === keyword);
    return match ? { category: match.name.trim().toLowerCase(), source: 'automatic' }
      : { category: '', source: 'fallback' };
  };
}

type Identity = Pick<ImportRow,'date'|'amount'|'description'|'type'|'account_id'|'card'|'reference'>;

function fingerprint(row:Identity){
  return 'match:'+createHash('sha256').update(JSON.stringify([row.date,normalize(row.description),row.type,Math.round(Number(row.amount)*100)])).digest('hex');
}

export async function reviewRows(user: number, rows: ImportRow[], connection: Connection = db) {
  const accounts = await connection.query('SELECT id FROM accounts WHERE user_id=$1', [user]);
  const cards = await connection.query('SELECT name FROM cards WHERE user_id=$1', [user]);
  const accountIds = new Set(accounts.rows.map(a => String(a.id)));
  const names = new Set(cards.rows.map(c => c.name));
  for (const row of rows) {
    if (row.account_id !== null && !accountIds.has(String(row.account_id))) throw fail('Conta inválida.');
    if (row.card && (row.type === 'income' || !names.has(row.card))) throw fail('Cartão inválido para o lançamento.');
  }
  const existing = await connection.query<Identity & {id:number;is_paid:boolean;eligible:boolean}>(
    `SELECT id,is_paid,(matched_batch IS NULL AND import_batch IS NULL AND import_reference IS NULL) AS eligible,date::text,amount,description,type,account_id,card,import_reference AS reference
     FROM transactions WHERE user_id=$1 AND NOT recurrence_hidden
       AND (date BETWEEN (SELECT min(d)-3 FROM unnest($2::date[]) d) AND (SELECT max(d)+3 FROM unnest($2::date[]) d) OR import_reference = ANY($3::text[]))`,
    [user, [...new Set(rows.map(r => r.date))], rows.map(r => r.reference || fingerprint(r))]);
  const refs = new Set<string>();
  const seen = new Map<string, boolean>();
  function check(row: Identity) {
    const scope = [row.card || row.account_id == null ? '' : String(row.account_id), row.card || ''];
    const ref = JSON.stringify([...scope, row.reference]);
    const key = JSON.stringify([...scope, row.date, row.type, Math.round(Number(row.amount) * 100), normalize(row.description)]);
    const duplicate = row.reference && refs.has(ref) ? 'reference'
      : (!row.reference&&refs.has(JSON.stringify([...scope,fingerprint(row)]))) || seen.has(key) && (!row.reference || !seen.get(key)) ? 'similar' : null;
    if (row.reference) refs.add(ref);
    seen.set(key, (seen.get(key) ?? true) && !!row.reference);
    return duplicate;
  }
  existing.rows.forEach(check);
  const suggest = await categorizer(user, connection);
  const byDescription=new Map<string,typeof existing.rows>();
  for(const t of existing.rows){
    const key=matchKey(t.description,t.type);
    const matches=byDescription.get(key)??[];
    matches.push(t);
    byDescription.set(key,matches);
  }
  const byAmount=new Map<number,typeof existing.rows>();
  for(const t of existing.rows) if(t.eligible){
    const candidates=byAmount.get(Number(t.amount))??[];
    candidates.push(t);
    byAmount.set(Number(t.amount),candidates);
  }
  const transfers=await connection.query(`SELECT date::text,source_account_id,destination_account_id,amount FROM account_transfers
    WHERE user_id=$1 AND date=ANY($2::date[])`,[user,rows.map(r=>r.date)]);
  return rows.map(row => ({ ...row, duplicate: check(row),
    difference:byDescription.get(matchKey(row.description,row.type))?.find(t=>t.date===row.date&&Number(t.amount)!==row.amount
      && (t.card||null)===(row.card||null)&&(row.card||Number(t.account_id)===Number(row.account_id)))?.amount,
    transfer:!row.card && !!row.account_id && transfers.rows.some(t=>t.date===row.date && Number(t.amount)===row.amount &&
      Number(row.type==='income'?t.destination_account_id:t.source_account_id)===row.account_id),
    candidates:(byAmount.get(row.amount)??[]).filter(t=>row.type===t.type && (row.card||null)===(t.card||null)
      && (row.card || Number(t.account_id)===Number(row.account_id))
      && Math.abs(Date.parse(t.date)-Date.parse(row.date))<=3*86400000).slice(0,12)
      .map(t=>({id:Number(t.id),date:t.date,description:t.description,paid:t.is_paid})),
    ...(row.category ? { category: row.category, source: 'file' } : suggest(row.description, row.type,row.amount,row.card)) }));
}

export async function atomic<T>(work: (client: PoolClient) => Promise<T>) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

export function commitImport(user: number, id: string, filename: string, rows: ImportRow[]) {
  return atomic(async client => {
    // Serialize confirmations for this owner, then check again against the latest committed data.
    await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [user]);
    const reviewed = await reviewRows(user, rows, client);
    if (reviewed.some(r => r.duplicate === 'reference' || (r.duplicate && !r.allowSimilar && !r.match))) {
      throw fail('Há lançamentos repetidos. Atualize a prévia antes de confirmar.');
    }
    if (reviewed.some(row => !row.match && !row.category)) {
      throw fail('Informe uma categoria para cada lançamento antes de importar.');
    }
    const batch = await client.query(
      'INSERT INTO import_batches(id,user_id,filename,imported) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id',
      [id,user,filename,rows.length]);
    if (!batch.rows.length) throw fail('Este lote já foi processado.');
    for(const r of reviewed){
      if(!r.match) continue;
      if(!r.candidates.some(c=>c.id===r.match)) throw fail('Correspondência inválida. Atualize a prévia.');
      const changed=await client.query(`UPDATE transactions SET matched_batch=$1,matched_before=jsonb_build_object('paid',is_paid),
        is_paid=is_paid OR $2,import_reference=$3
        WHERE id=$4 AND user_id=$5 AND matched_batch IS NULL AND import_batch IS NULL AND NOT recurrence_hidden
        AND amount=$6 AND type::text=$7 AND card IS NOT DISTINCT FROM $8::text
        AND (card IS NOT NULL OR account_id IS NOT DISTINCT FROM $9::bigint)
        AND abs(date-$10::date)<=3 RETURNING id`,
        [id,r.is_paid,r.reference||fingerprint(r),r.match,user,r.amount,r.type,r.card,r.account_id,r.date]);
      if(!changed.rows.length) throw fail('Vínculo já usado ou alterado.');
    }
    await client.query(
      `INSERT INTO transactions(user_id,description,amount,type,category,date,account_id,card,is_paid,
          is_fixed,installments,installment_number,import_batch,import_reference)
       SELECT $1, r.description, r.amount, (jsonb_populate_record(NULL::transactions,jsonb_build_object('type',r.type))).type,
         r.category, r.date, r.account_id, r.card, r.type='income' OR r.is_paid, false, 1, 1, $2, r.reference
       FROM jsonb_to_recordset($3::jsonb) AS r(description text,amount numeric,type text,category text,date date,
          account_id bigint,card text,is_paid boolean,reference text)`, [user,id,JSON.stringify(reviewed.filter(r=>!r.match))]);
    return { id, imported: rows.length };
  });
}

export async function undoImport(user: number, id: string) {
  const { rows } = await db.query(
    `WITH batch AS (
       UPDATE import_batches SET undone_at=CURRENT_TIMESTAMP WHERE id=$1 AND user_id=$2 AND undone_at IS NULL RETURNING id
     ), unlinked AS (
       UPDATE transactions SET is_paid=coalesce((matched_before->>'paid')::boolean,is_paid),
        matched_before=NULL,matched_batch=NULL,import_reference=NULL
       WHERE user_id=$2 AND matched_batch IN (SELECT id FROM batch)
     ), removed AS (
       DELETE FROM transactions WHERE user_id=$2 AND import_batch IN (SELECT id FROM batch) RETURNING id
     )
     SELECT id, (SELECT COUNT(*)::int FROM removed) AS removed FROM batch`, [id,user]);
  return rows[0];
}

export async function editBatch(user: number, edit: BatchEdit) {
  return atomic(async client => {
    if (edit.account_id != null && !(await client.query(
      'SELECT id FROM accounts WHERE user_id=$1 AND id=$2 FOR KEY SHARE', [user, edit.account_id])).rows.length) {
      throw fail('Conta inválida.');
    }
    const { rows } = await client.query(
      `UPDATE transactions SET category=COALESCE($3,category),
         account_id=CASE WHEN $4 THEN $5::bigint ELSE account_id END, is_paid=COALESCE($6, is_paid)
       WHERE user_id=$1 AND id=ANY($2::bigint[]) AND NOT recurrence_hidden
         AND ($6::boolean IS NULL OR type='expense') RETURNING id`,
      [user,edit.ids,edit.category ?? null,edit.account_id !== undefined,edit.account_id ?? null,edit.is_paid ?? null]);
    if (rows.length !== edit.ids.length) throw fail('Confira os lançamentos selecionados. Apenas despesas aceitam alteração do pagamento.');
    return { updated: rows.length };
  });
}
