import db from '../config/db';
import type { GoalInput, GoalPatch } from '../validators/financial.schema';

const today = "(clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date";

export async function createGoal(userId: number, data: GoalInput) {
  const { rows } = await db.query(
    `WITH created AS (
       INSERT INTO goals (user_id, name, target_amount, current_amount, deadline, account_id, color, icon, completed_at)
       VALUES ($1, $2, $3::numeric, $4::numeric, $5, $6, COALESCE($7, '#236344'), COALESCE($8, 'piggy'),
               CASE WHEN $4::numeric >= $3::numeric THEN ${today} END)
       RETURNING *
     ), opening AS (
       INSERT INTO goal_movements (goal_id, kind, amount, balance_after)
       SELECT id, 'opening', current_amount, current_amount FROM created WHERE current_amount > 0
     )
     SELECT * FROM created`,
    [userId, data.name, data.target_amount, data.current_amount ?? 0, data.deadline ?? null,
      data.account_id ?? null, data.color ?? null, data.icon ?? null],
  );
  return rows[0];
}

export async function updateGoal(userId: number, id: number, data: GoalPatch) {
  const { rows } = await db.query(
    `UPDATE goals SET name = COALESCE($3, name), target_amount = COALESCE($4::numeric, target_amount),
       deadline = CASE WHEN $5 THEN $6::date ELSE deadline END,
       account_id = CASE WHEN $7 THEN $8::bigint ELSE account_id END,
       color = COALESCE($9, color), icon = COALESCE($10, icon),
       completed_at = CASE
         WHEN current_amount < COALESCE($4::numeric, target_amount) THEN NULL
         WHEN current_amount < target_amount THEN ${today}
         ELSE completed_at END
     WHERE user_id = $1 AND id = $2 RETURNING id`,
    [userId, id, data.name ?? null, data.target_amount ?? null, data.deadline !== undefined, data.deadline ?? null,
      data.account_id !== undefined, data.account_id ?? null, data.color ?? null, data.icon ?? null],
  );
  return rows.length > 0;
}

export type MovementKind = 'contribution' | 'withdrawal';

export async function moveGoalFunds(userId: number, id: number, kind: MovementKind, amount: number, note: string) {
  // The guarded UPDATE serializes concurrent changes. A failed ledger insert rolls back the balance.
  const { rows } = await db.query(
    `WITH changed AS (
       UPDATE goals SET current_amount = current_amount + $3::numeric,
         completed_at = CASE
           WHEN current_amount + $3::numeric < target_amount THEN NULL
           WHEN current_amount < target_amount THEN ${today}
           ELSE completed_at END
       WHERE user_id = $1 AND id = $2 AND current_amount + $3::numeric BETWEEN 0 AND 9999999999.99
       RETURNING id, current_amount, completed_at
     ), recorded AS (
       INSERT INTO goal_movements (goal_id, kind, amount, balance_after, note)
       SELECT id, $4, abs($3::numeric), current_amount, $5 FROM changed
     )
     SELECT * FROM changed`,
    [userId, id, kind === 'withdrawal' ? -amount : amount, kind, note],
  );
  return rows[0];
}

export async function readGoalHistory(userId: number, id: number) {
  const { rows } = await db.query(
    `SELECT m.id, m.kind, m.amount, m.balance_after, m.note, m.created_at
     FROM goals g LEFT JOIN goal_movements m ON m.goal_id = g.id
     WHERE g.user_id = $1 AND g.id = $2 ORDER BY m.id DESC`, [userId, id],
  );
  if (!rows.length) return null;
  return rows.filter(row => row.id !== null).map(row => ({
    ...row, amount: Number(row.amount), balance_after: Number(row.balance_after),
  }));
}
