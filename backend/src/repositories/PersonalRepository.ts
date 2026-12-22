import { randomUUID } from "node:crypto";
import { z } from "zod";
import db from "../config/db";
import { money } from "../validators/financial.schema";
import { atomic } from "./ImportRepository";

const day = z.iso.date().refine((d) => d >= "1900-01-01" && d < "2200-01-01");
const id = z.number().int().positive();
const issue = (message: string) => Object.assign(new Error(message), { statusCode: 409 });
export const itemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  amount: money,
  start_date: day,
  account_id: id.nullable(),
  kind: z.enum([
    "holiday",
    "salary",
    "pix",
    "debt",
    "asset",
    "investment",
    "reserve",
    "envelope",
    "check",
    "favorite",
    "limit",
  ]),
  details: z.object({
    last: id.max(31).optional(),
    count: id.max(600).optional(),
    rate: z.number().min(0).max(100).optional(),
    principal: money.optional(),
    balance: money.optional(),
    destination: id.optional(),
    end: day.optional(),
    down: money.optional(),
    category: z.string().trim().min(1).max(80).optional(),
    card: z.string().max(120).optional(),
    paid: z.number().int().min(0).max(600).optional(),
  }),
});

export async function createItem(user: number, input: unknown) {
  const v = itemSchema.parse(input),
    d = v.details,
    key = randomUUID();
  if (!v.amount && !["holiday", "check", "asset", "investment"].includes(v.kind))
    throw issue("Informe um valor positivo.");
  if (v.kind === "debt" && (!d.count || (d.paid ?? 0) >= d.count || !d.principal))
    throw issue("Confira o contrato e as parcelas pagas.");
  if (v.kind === "pix" && (!d.last || d.last < Number(v.start_date.slice(-2))))
    throw issue("Confira o intervalo do PIX.");
  if (d.end && d.end < v.start_date) throw issue("Confira a data final.");
  return atomic(async (client) => {
    if (v.kind === "limit") {
      if (
        !d.end ||
        !d.card ||
        !(await client.query("SELECT id FROM cards WHERE user_id=$1 AND name=$2", [user, d.card])).rows.length
      )
        throw issue("Confira o cartão e o período do limite.");
    }
    if (
      d.destination &&
      (v.account_id === d.destination ||
        !(await client.query("SELECT id FROM accounts WHERE user_id=$1 AND id=$2", [user, d.destination])).rows
          .length)
    )
      throw issue("Destino inválido.");
    await client.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [user]);
    if (
      v.kind === "reserve" &&
      (!v.account_id ||
        (
          await client.query(
            "SELECT id FROM personal_items WHERE user_id=$1 AND account_id=$2 AND kind='reserve'",
            [user, v.account_id],
          )
        ).rows.length)
    )
      throw issue("Escolha uma conta sem outra meta automática.");
    if (v.kind === "salary" || v.kind === "pix") {
      const conflict = await client.query(
        `SELECT id FROM personal_items WHERE user_id=$1 AND kind=$2
       AND date_trunc('month',start_date::timestamp)<=COALESCE($3::date,'infinity')
       AND COALESCE((details->>'end')::date,'infinity')>=date_trunc('month',$4::timestamp)`,
        [user, v.kind, d.end ?? null, v.start_date],
      );
      if (conflict.rows.length)
        throw issue("Já existe uma previsão para este período. Encerre a anterior antes de cadastrar outra.");
    }
    await client.query(
      `INSERT INTO personal_items(id,user_id,kind,name,amount,account_id,start_date,details)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
      [key, user, v.kind, v.name, v.amount, v.account_id, v.start_date, JSON.stringify(d)],
    );
    if (v.kind === "debt") {
      await client.query(
        `INSERT INTO transactions(user_id,description,amount,type,category,date,account_id,is_paid,
         installments,installment_number,installment_group_id)
       SELECT $1,$2,$3,'expense','financiamento',($4::date+(n-1)*interval '1 month')::date,$5,false,$6,n,$7
       FROM generate_series($8::int+1,$6::int) n`,
        [user, v.name, v.amount, v.start_date, v.account_id, d.count, key, d.paid ?? 0],
      );
    }
    return { id: key };
  });
}

export async function plannedIncome(user: number, first: string, last: string) {
  const result = await db.query(
    `WITH periods AS (
    SELECT i.*,m::date AS month,(m+interval '1 month - 1 day')::date AS final
    FROM personal_items i CROSS JOIN LATERAL generate_series(
      date_trunc('month',greatest(i.start_date,$2::date)::timestamp),$3::date::timestamp,interval '1 month') m
    WHERE i.user_id=$1 AND kind IN ('salary','pix')
    AND (details->>'end' IS NULL OR m::date<=(details->>'end')::date)
  ) SELECT id,month::text,kind,name AS description,amount,account_id,
    CASE WHEN kind='salary' THEN (
      SELECT final-n FROM generate_series(0,30) n WHERE EXTRACT(isodow FROM final-n)<=5
      AND NOT EXISTS(SELECT 1 FROM personal_items h WHERE h.user_id=$1 AND h.kind='holiday' AND h.start_date=final-n)
      ORDER BY n LIMIT 1
    ) ELSE least(month+COALESCE((details->>'last')::int,1)-1,final) END::text AS date,
    least(month+extract(day from start_date)::int-1,final)::text AS earliest
    FROM periods p WHERE NOT EXISTS(SELECT 1 FROM transactions t WHERE t.user_id=$1
      AND t.installment_group_id=p.id::text AND t.plan_month=p.month) ORDER BY month,kind`,
    [user, first, last],
  );
  return result.rows.map((r) => ({ ...r, amount: Number(r.amount) }));
}

export async function confirmIncome(user: number, input: unknown) {
  const v = z
    .object({
      id: z.uuid(),
      month: day.refine((s) => s.endsWith("-01")),
      date: day,
      amount: money.positive(),
      existing: id.nullish(),
    })
    .parse(input);
  if (v.existing) {
    const linked = await db.query(
      `UPDATE transactions t SET plan_month=$1,installment_group_id=i.id::text
      FROM personal_items i WHERE t.user_id=$2 AND t.id=$3 AND i.id=$4 AND i.user_id=$2 AND i.kind IN ('salary','pix')
       AND t.type='income' AND NOT t.recurrence_hidden AND NOT t.is_fixed AND t.installment_group_id IS NULL
       AND t.date<=(now() AT TIME ZONE 'America/Sao_Paulo')::date AND abs(t.date-$1::date)<45
       AND date_trunc('month',i.start_date::timestamp)<=$1 AND (i.details->>'end' IS NULL OR $1<=(i.details->>'end')::date)
       AND NOT EXISTS(SELECT 1 FROM transactions r WHERE r.user_id=$2 AND r.installment_group_id=i.id::text AND r.plan_month=$1)
       RETURNING t.id`,
      [v.month, user, v.existing, v.id],
    );
    if (!linked.rows.length) throw issue("Recebimento já vinculado ou indisponível.");
    return;
  }
  const result = await db.query(
    `INSERT INTO transactions(user_id,description,amount,type,category,date,account_id,is_paid,installment_group_id,plan_month)
    SELECT user_id,name,$3,'income',CASE WHEN kind='salary' THEN 'salario' ELSE 'pix' END,$4::date,account_id,true,id::text,$5::date
    FROM personal_items WHERE user_id=$1 AND id=$2 AND kind IN ('salary','pix')
    AND $4::date <= (now() AT TIME ZONE 'America/Sao_Paulo')::date
    AND date_trunc('month',start_date::timestamp)<=$5::date AND (details->>'end' IS NULL OR $5::date<=(details->>'end')::date)
    ON CONFLICT DO NOTHING RETURNING id`,
    [user, v.id, v.amount, v.date, v.month],
  );
  if (!result.rows.length) throw issue("Receita já confirmada, ausente ou data futura.");
}

export async function personalData(user: number) {
  const { rows } = await db.query(
    `WITH clock AS (SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date AS today)
    SELECT today::text,(today-interval '12 months')::date::text AS first,(today+interval '14 months')::date::text AS last,
    (SELECT COALESCE(json_agg(p ORDER BY start_date DESC),'[]') FROM personal_items p WHERE user_id=$1) AS items,
    (SELECT COALESCE(json_agg(x ORDER BY date,id),'[]') FROM (
      SELECT t.id,t.date,t.amount,t.type,t.description,t.category,
        (SELECT i.kind FROM personal_items i WHERE i.user_id=t.user_id AND i.id::text=t.installment_group_id AND t.plan_month IS NOT NULL) AS plan_kind,t.account_id,t.card,t.is_paid,t.installments,t.installment_number,
        t.installment_group_id,t.is_fixed,t.allocation,t.plan_month,t.matched_batch,t.payment_group,
        CASE WHEN c.due_day IS NOT NULL THEN least(b.month+c.due_day-1,(b.month+interval '1 month - 1 day')::date) END AS due
      FROM transactions t LEFT JOIN cards c ON c.name=t.card AND c.user_id=t.user_id
      CROSS JOIN LATERAL(SELECT card_invoice_month(t.date,t.billing_day,c.closing_day,c.due_day) AS month) b
      WHERE t.user_id=$1 AND NOT t.recurrence_hidden AND (t.date>=today-interval '13 months' OR t.payment_group IS NOT NULL OR t.installments>1 OR NOT t.is_paid OR t.plan_month IS NOT NULL)
    ) x) AS entries FROM clock`,
    [user],
  );
  const data = rows[0];
  return { ...data, expected: await plannedIncome(user, data.first, data.last) };
}

export async function settle(user: number, input: unknown) {
  const v = z
    .object({
      id,
      amount: money.positive(),
      discount: money.default(0),
      account: id.nullable(),
      mode: z.enum(["payment", "refund", "advance"]),
    })
    .parse(input);
  return atomic(async (client) => {
    const t = (
      await client.query(
        `SELECT *, (now() AT TIME ZONE 'America/Sao_Paulo')::date::text AS today
      FROM transactions WHERE id=$1 AND user_id=$2 AND type='expense' AND NOT recurrence_hidden FOR UPDATE`,
        [v.id, user],
      )
    ).rows[0];
    const left = t
      ? Math.round(Number(t.amount) * 100) - Math.round(v.amount * 100) - Math.round(v.discount * 100)
      : -1;
    if (!t || left < 0 || t.allocation || t.matched_batch || (t.is_paid && v.mode !== "refund"))
      throw issue("Confira o valor, a divisão e o estado da parcela.");
    if (v.mode === "refund") {
      if (v.discount || !t.card) throw issue("Confira o estorno.");
      await client.query("UPDATE transactions SET amount=$1,recurrence_hidden=$2 WHERE user_id=$3 AND id=$4", [
        left / 100 || t.amount,
        !left,
        user,
        v.id,
      ]);
      return;
    }
    if (!left) {
      await client.query(
        `UPDATE transactions SET is_paid=true, amount=$1,account_id=coalesce($2,account_id),
        date=CASE WHEN $3 THEN $4::date ELSE LEAST(date,$4::date) END,
        billing_day=CASE WHEN $3 THEN NULL ELSE billing_day END WHERE id=$5 AND user_id=$6`,
        [v.amount, v.account, v.mode === "advance", t.today, v.id, user],
      );
    } else {
      await client.query("UPDATE transactions SET amount=$1 WHERE id=$2 AND user_id=$3", [
        left / 100,
        v.id,
        user,
      ]);
      await client.query(
        `INSERT INTO transactions(user_id,description,amount,type,category,date,account_id,card,is_paid,billing_day,payment_group)
        SELECT user_id,left(description,230)||' (pagamento parcial)',$1,type,category,least(date,$2::date),coalesce($3,account_id),card,true,billing_day,installment_group_id
        FROM transactions WHERE id=$4 AND user_id=$5`,
        [v.amount, t.today, v.account, v.id, user],
      );
    }
  });
}
