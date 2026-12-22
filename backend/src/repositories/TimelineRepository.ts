import { plannedIncome } from './PersonalRepository';
import db from '../config/db';

export type CalendarMonth = { month: number; year: number };

// A single snapshot keeps an expense from appearing both in the opening
// balance and in the pending list when another request marks it as paid.
export async function readTimeline(userId: number, month?: CalendarMonth) {
  const { rows } = await db.query(
    `WITH parameters AS (
       SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date AS today,
              make_date($2::integer, $3::integer, 1) AS first_day
     ), bounds AS (
       SELECT *, CASE WHEN first_day IS NULL THEN (today + interval '12 months')::date
                      ELSE (first_day + interval '1 month')::date END AS until_day
       FROM parameters
     ), entries AS (
       SELECT t.id::text AS id, t.date, t.description, t.amount, t.type::text AS type,
              t.is_paid IS TRUE AS paid, t.is_fixed IS TRUE AS recurring, t.card,
              CASE WHEN c.due_day IS NOT NULL THEN LEAST(
                bill.month_start + (c.due_day - 1),
                (bill.month_start + interval '1 month - 1 day')::date
              ) END AS due
       FROM transactions t CROSS JOIN bounds b
       LEFT JOIN LATERAL (
         SELECT closing_day, due_day FROM cards
         WHERE user_id = t.user_id AND name = t.card AND t.type = 'expense' ORDER BY id LIMIT 1
       ) c ON true
       CROSS JOIN LATERAL (
         SELECT card_invoice_month(t.date, t.billing_day, c.closing_day, c.due_day) AS month_start
       ) bill
       WHERE t.user_id = $1 AND NOT t.recurrence_hidden AND t.date < b.until_day
         AND CASE WHEN b.first_day IS NULL
             THEN t.date > b.today OR (t.type = 'expense' AND t.is_paid IS NOT TRUE)
             ELSE t.date >= b.first_day - interval '2 months' END
     )
     SELECT b.today::text, b.until_day::text,
       CASE WHEN b.first_day IS NULL THEN
         COALESCE((SELECT SUM(initial_balance) FROM accounts WHERE user_id = $1), 0) +
         COALESCE((SELECT SUM(CASE WHEN type = 'income' THEN amount ELSE -amount END)
                   FROM transactions WHERE user_id = $1 AND NOT recurrence_hidden
                     AND date <= b.today AND (type = 'income' OR is_paid IS TRUE)), 0)
       END AS current_balance,
       COALESCE((SELECT json_agg(e ORDER BY e.date, e.id) FROM entries e
         WHERE CASE WHEN b.first_day IS NULL
             THEN e.paid OR COALESCE(e.due, e.date) < b.until_day
             ELSE e.date >= b.first_day OR (e.due >= b.first_day AND e.due < b.until_day) END
       ), '[]'::json) AS entries
     FROM bounds b`,
    [userId, month?.year ?? null, month?.month ?? null],
  );
  const result = rows[0]!;
  const first = month ? String(month.year).padStart(4,'0')+'-'+String(month.month).padStart(2,'0')+'-01' : result.today;
  const expected=await plannedIncome(userId,first,result.until_day);
  for(const plan of expected) if(plan.date>=first && plan.date<result.until_day) result.entries.push({
    id:plan.id+'-'+plan.month,description:plan.description+' (previsto)',date:plan.date,type:'income',
    amount:plan.amount,paid:false,recurring:true,card:null,due:null,expected:true
  });
  return { today: String(result.today), until: String(result.until_day),
    currentBalance: month ? null : Number(result.current_balance), entries: result.entries };
}
