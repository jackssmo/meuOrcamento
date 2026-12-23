import { budgetSpan } from './budgetPeriod';
import type { PoolClient } from 'pg';
import db from '../config/db';
import { toCents } from '../utils/money';

type Entry = {
  period: number;
  category: string;
  id: number | string | null;
  amount: string | null;
  rollover: boolean | null;
  spent: string;
};

type Month = { month: number; year: number };
type Move = Month & { source_id: number; destination_id: number; amount: number };

export async function readBudget(userId: number, { month, year }: Month, connection: Pick<PoolClient, 'query'> = db) {
  // Serial month numbers keep January and December adjacent. Read each budget
  // period only once, including gaps needed to calculate the spending average.
  const current = year * 12 + month - 1;
  const { rows } = await connection.query<Entry>(
    `WITH plans AS MATERIALIZED (
       SELECT id, lower(trim(category)) AS category, amount, rollover, year::int * 12 + month - 1 AS period
       FROM budgets WHERE user_id=$1 AND year::int * 12 + month - 1 <= $2::int
     ), months AS (
       SELECT period FROM plans UNION SELECT generate_series($2::int-3, $2::int)
     ), periods AS MATERIALIZED (
       SELECT period, ${budgetSpan('period % 12 + 1', 'period / 12')} AS span FROM months
     ), expenses AS (
       SELECT p.period, lower(trim(part.category)) AS category, sum(part.amount) AS spent
       FROM periods p JOIN transactions t ON t.date >= lower(p.span) AND t.date < upper(p.span)
       CROSS JOIN LATERAL jsonb_to_recordset(COALESCE(t.allocation,jsonb_build_array(jsonb_build_object('category',t.category,'amount',t.amount)))) part(category text,amount numeric)
       WHERE t.user_id=$1 AND t.type='expense' AND NOT t.recurrence_hidden
       GROUP BY p.period, lower(trim(part.category))
     )
     SELECT period, category, b.id, b.amount, b.rollover, COALESCE(e.spent,0) AS spent
     FROM plans b FULL JOIN expenses e USING (period,category)
     ORDER BY period,category`,
    [userId, current],
  );

  const balances = new Map<string, { period: number; remaining: number }>();
  const history = new Map<string, number>();
  const monthsWithExpenses = new Set<number>();
  const budgets = [];
  const unplanned = [];
  const previous = new Map<string, number>();
  for (const row of rows) {
    const { period, category } = row;
    const spent = toCents(Number(row.spent));
    if (period >= current - 3 && period < current && spent > 0) {
      history.set(category, (history.get(category) ?? 0) + spent);
      monthsWithExpenses.add(period);
    }
    if (row.id === null) {
      if (period === current) unplanned.push({ category, spent_amount: spent / 100 });
      continue;
    }
    const last = balances.get(category);
    const carried = row.rollover && last?.period === period - 1 ? Math.max(0, last.remaining) : 0;
    const amount = toCents(Number(row.amount));
    const remaining = amount + carried - spent;
    balances.set(category, { period, remaining });
    if (period === current - 1) previous.set(category, Math.max(0, remaining) / 100);
    if (period === current) {
      budgets.push({
        id: Number(row.id), month, year, category, amount: amount / 100, rollover: Boolean(row.rollover),
        carried_amount: carried / 100, spent_amount: spent / 100, remaining_amount: remaining / 100,
      });
    }
  }
  return {
    budgets, unplanned, previous: Object.fromEntries(previous),
    history_months: monthsWithExpenses.size,
    suggestions: Object.fromEntries(Array.from(history, ([category, cents]) =>
      [category, Math.round(cents / monthsWithExpenses.size) / 100])),
  };
}

export async function copyPreviousBudget(userId: number, { month, year }: Month) {
  const { rows } = await db.query(
    `INSERT INTO budgets (user_id, category, month, year, amount, rollover)
     SELECT user_id, lower(trim(category)), $2, $3, amount, rollover
     FROM budgets prior WHERE user_id=$1 AND month=$4 AND year=$5
       AND NOT EXISTS (SELECT 1 FROM budgets target
           WHERE target.user_id=$1 AND target.month=$2 AND target.year=$3
             AND lower(trim(target.category))=lower(trim(prior.category)))
     ON CONFLICT (user_id, category, month, year) DO NOTHING RETURNING id`,
    [userId, month, year, month === 1 ? 12 : month - 1, month === 1 ? year - 1 : year],
  );
  return rows.length;
}

export async function moveBudget(userId: number, input: Move) {
  const connection = await db.connect();
  try {
    await connection.query('BEGIN');
    // Lock both allocations in the same order for transfers in either direction.
    const { rows } = await connection.query(
      `SELECT id FROM budgets WHERE user_id=$1 AND month=$2 AND year=$3 AND id IN ($4,$5)
       ORDER BY id FOR UPDATE`,
      [userId, input.month, input.year, input.source_id, input.destination_id],
    );
    if (rows.length !== 2) {
      await connection.query('ROLLBACK');
      return 'missing';
    }
    const { budgets } = await readBudget(userId, input, connection);
    const source = budgets.find(b => b.id === input.source_id)!;
    const destination = budgets.find(b => b.id === input.destination_id)!;
    if (input.amount > Math.min(source.amount, source.remaining_amount) ||
        toCents(destination.amount) + toCents(input.amount) > 999_999_999_999) {
      await connection.query('ROLLBACK');
      return 'insufficient';
    }
    await connection.query(
      `UPDATE budgets SET amount=amount + CASE WHEN id=$2 THEN -$4::numeric ELSE $4::numeric END
       WHERE user_id=$1 AND id IN ($2,$3)`,
      [userId, input.source_id, input.destination_id, input.amount],
    );
    await connection.query('COMMIT');
    return 'ok';
  } catch (error) {
    await connection.query('ROLLBACK');
    throw error;
  } finally {
    connection.release();
  }
}
