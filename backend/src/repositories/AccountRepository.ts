import db from '../config/db';
import type { TransferInput } from '../validators/financial.schema';

export async function readAccounts(userId: number, id?: number) {
  const { rows } = await db.query(
    `WITH movements AS (
       SELECT account_id, CASE WHEN type = 'income' THEN amount ELSE -amount END AS net
       FROM transactions
       WHERE user_id = $1 AND NOT recurrence_hidden AND account_id IS NOT NULL AND (type = 'income' OR is_paid IS TRUE)
         AND date <= (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date
       UNION ALL
       SELECT leg.account_id, leg.net
       FROM account_transfers t
       CROSS JOIN LATERAL (VALUES (t.source_account_id, -t.amount),
                                  (t.destination_account_id, t.amount)) AS leg(account_id, net)
       WHERE t.user_id = $1 AND t.date <= (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date
     )
     SELECT a.*, a.initial_balance + COALESCE(SUM(m.net), 0) AS current_balance
     FROM accounts a LEFT JOIN movements m ON m.account_id = a.id
     WHERE a.user_id = $1 AND ($2::int IS NULL OR a.id = $2)
     GROUP BY a.id ORDER BY a.id DESC`,
    [userId, id ?? null],
  );
  return rows.map(row => ({
    ...row,
    initial_balance: Number(row.initial_balance),
    current_balance: Number(row.current_balance),
    credit_limit: row.credit_limit === null ? null : Number(row.credit_limit),
  }));
}

export async function removeAccount(userId: number, id: number) {
  const { rows } = await db.query(
    `WITH target AS (
       SELECT id FROM accounts WHERE user_id = $1 AND id = $2 FOR UPDATE
     ), removed AS (
       DELETE FROM accounts WHERE id IN (SELECT id FROM target)
       AND NOT EXISTS (SELECT 1 FROM transactions WHERE user_id = $1 AND account_id = $2)
       AND NOT EXISTS (SELECT 1 FROM personal_items WHERE user_id=$1 AND account_id=$2)
       AND NOT EXISTS (SELECT 1 FROM goals WHERE user_id = $1 AND account_id = $2)
       AND NOT EXISTS (SELECT 1 FROM recurrences WHERE user_id = $1 AND account_id = $2)
       AND NOT EXISTS (SELECT 1 FROM account_transfers WHERE user_id = $1
                       AND (source_account_id = $2 OR destination_account_id = $2))
       RETURNING id
     )
     SELECT EXISTS (SELECT 1 FROM removed) AS deleted FROM target`,
    [userId, id],
  );
  return rows[0]?.deleted as boolean | undefined;
}

export async function readTransfers(userId: number, month: number, year: number) {
  const { rows } = await db.query(
    `SELECT t.id, t.source_account_id, t.destination_account_id, to_char(t.date, 'YYYY-MM-DD') AS date, t.amount, t.description,
            origin.name AS source_name, destination.name AS destination_name
     FROM account_transfers t
     JOIN accounts origin ON origin.id = t.source_account_id AND origin.user_id = t.user_id
     JOIN accounts destination ON destination.id = t.destination_account_id AND destination.user_id = t.user_id
     WHERE t.user_id = $1 AND t.date <@ (SELECT budget_period($1::integer, $2, $3))
     ORDER BY t.date DESC, t.id DESC`,
    [userId, month, year],
  );
  return rows.map(row => ({ ...row, amount: Number(row.amount) }));
}

export async function saveTransfer(userId: number, input: TransferInput, id?: number) {
  // One row describes both sides. Composite foreign keys validate both owners atomically.
  const values = [userId, input.source_account_id, input.destination_account_id,
    input.amount, input.date, input.description];
  const result = id === undefined
    ? await db.query(
      `INSERT INTO account_transfers (user_id, source_account_id, destination_account_id, amount, date, description)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`, values)
    : await db.query(
      `UPDATE account_transfers SET source_account_id = $2, destination_account_id = $3,
              amount = $4, date = $5, description = $6
       WHERE user_id = $1 AND id = $7 RETURNING *`, [...values, id]);
  const row = result.rows[0];
  return row && { ...row, amount: Number(row.amount) };
}

export async function removeTransfer(userId: number, id: number) {
  const { rows } = await db.query(
    'DELETE FROM account_transfers WHERE user_id = $1 AND id = $2 RETURNING id', [userId, id],
  );
  return rows.length > 0;
}
