import type { NextFunction, Response } from 'express';
import type { AuthRequest } from '../middleware/auth.middleware';
import db from '../config/db';
import { extendSchedules, setPaused } from '../repositories/RecurrenceRepository';

export async function prepareRecurrences(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.user) return res.status(401).json({ error: 'Usuário não autenticado.' });
  const year = Number(req.method === 'GET' ? req.query.year : req.body?.year);
  await extendSchedules(req.user.id, Number.isInteger(year) && year >= 1 && year <= 9999 ? year : undefined);
  return next();
}

export async function pauseRecurrence(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Usuário não autenticado.' });
  if (typeof req.params.id !== 'string' || typeof req.body?.paused !== 'boolean') {
    return res.status(400).json({ error: 'Informe a recorrência e o estado de pausa.' });
  }
  const found = await setPaused(req.user.id, req.params.id, req.body.paused);
  if (!found) return res.status(404).json({ error: 'Recorrência não encontrada.' });
  return res.status(204).send();
}

export async function listRecurrences(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Usuário não autenticado.' });
  const params = [req.user.id];
  const { rows } = await db.query(
    `WITH today AS (SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date AS day)
     SELECT r.id,r.description,r.type,r.amount,r.frequency,r.start_date::text,r.end_date::text,
       r.subscription,r.reminder_days,r.paused,r.card,r.category,
       row_to_json(upcoming) AS upcoming,
       (r.end_date < today.day OR (r.ended AND upcoming.id IS NULL AND NOT r.paused)) IS TRUE AS finished
     FROM recurrences r CROSS JOIN today
     LEFT JOIN LATERAL (
       SELECT t.* FROM transactions t
       WHERE t.user_id=r.user_id AND t.installment_group_id=r.id AND t.is_fixed AND NOT t.recurrence_hidden
         AND t.date >= today.day AND (t.type='income' OR NOT t.is_paid)
       ORDER BY t.date,t.id LIMIT 1
     ) upcoming ON true
     WHERE r.user_id=$1 ORDER BY finished,r.paused,upcoming.date,r.description`, params);
  const reminders = await db.query(
    `WITH today AS (SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date AS day)
     SELECT t.*,t.date-today.day AS days_left
     FROM transactions t JOIN recurrences r ON r.user_id=t.user_id AND r.id=t.installment_group_id
     CROSS JOIN today WHERE t.user_id=$1 AND t.is_fixed AND NOT t.recurrence_hidden AND NOT t.is_paid
       AND t.type='expense' AND t.date <= today.day+r.reminder_days
     ORDER BY t.date,t.id`, params);
  // Only suggest patterns from independent charges, never installments or generated rows.
  const suggestions = await db.query(
    `WITH entries AS (
       SELECT lower(trim(description)) AS label, amount, date,
         date-lag(date) OVER (PARTITION BY lower(trim(description)),amount ORDER BY date,id) AS gap
       FROM transactions WHERE user_id=$1 AND type='expense' AND NOT is_fixed AND installments=1
         AND date BETWEEN (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date-410
                      AND (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date
     )
     SELECT label,amount,max(date)::text AS last_date, count(*)::int+1 AS occurrences
     FROM entries e WHERE (gap BETWEEN 6 AND 8 OR gap BETWEEN 13 AND 15 OR gap BETWEEN 26 AND 33 OR gap BETWEEN 363 AND 367)
       AND NOT EXISTS (SELECT 1 FROM recurrences r WHERE r.user_id=$1 AND r.type='expense'
         AND lower(trim(r.description))=e.label AND r.amount=e.amount)
     GROUP BY label,amount ORDER BY max(date) DESC LIMIT 10`, params);
  return res.json({
    schedules: rows.map(row => ({ ...row, amount: Number(row.amount) })),
    reminders: reminders.rows.map(row => ({ ...row, amount: Number(row.amount) })),
    suggestions: suggestions.rows.map(row => ({ ...row, amount: Number(row.amount) })),
  });
}
