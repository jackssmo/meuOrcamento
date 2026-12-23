import { budgetDate } from './budgetPeriod';
import db from '../config/db';
import type { ReportFilters } from '../controllers/advancedReportController';

// All sections, including the two opening balances, share a snapshot.
// Cards filter spending, never the assets of the selected account.
export async function readAdvancedReport(userId: number, filters: ReportFilters) {
  const { start, end, compareStart, compareEnd, account, card, scope } = filters;
  const { rows } = await db.query(
    `WITH periods AS (
       SELECT * FROM (VALUES ('primary', $2::date, $3::date), ('comparison', $4::date, $5::date))
         AS ranges(period, first_day, last_day)
     ), settings AS (
       SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date AS today,
              COALESCE(SUM(initial_balance), 0) AS seed
       FROM accounts WHERE user_id = $1 AND ($6::bigint IS NULL OR id = $6)
       HAVING $6::bigint IS NULL OR $6 = 0 OR COUNT(*) > 0
     ), entries AS (
       SELECT t.id, t.date, ${filters.basis === 'budget' ? budgetDate : 't.date'} AS flow_date,
              t.description, t.type::text AS type, t.amount, t.category, t.allocation,
              a.id::text AS account_id, a.name AS account, NULLIF(t.card, '') AS card,
              (t.type = 'income' OR t.is_paid IS TRUE) AND t.date <= s.today AS realized
       FROM transactions t CROSS JOIN settings s
       LEFT JOIN accounts a ON a.id = t.account_id AND a.user_id = t.user_id
       WHERE t.user_id = $1 AND NOT t.recurrence_hidden
         AND t.date <= greatest($3::date, $5::date)
         AND ($6::bigint IS NULL OR a.id = $6 OR ($6 = 0 AND a.id IS NULL))
     ), cash AS (
       SELECT date, CASE WHEN type = 'income' THEN amount ELSE -amount END AS net
       FROM entries WHERE realized
       UNION ALL
       SELECT date, CASE WHEN destination_account_id = $6 THEN amount ELSE -amount END
       FROM account_transfers CROSS JOIN settings s
       WHERE user_id = $1 AND $6::bigint IN (source_account_id, destination_account_id)
         AND date <= least(s.today, greatest($3::date, $5::date))
     ), visible AS (
       SELECT p.period, e.* FROM periods p JOIN entries e ON e.flow_date BETWEEN p.first_day AND p.last_day
       WHERE ($7::text IS NULL OR COALESCE(e.card, '') = $7) AND ($8::boolean OR e.realized)
     ), grouped AS (
       SELECT period, flow_date AS date, type, part.category, account_id, account, card, SUM(part.amount) AS amount
       FROM visible v CROSS JOIN LATERAL jsonb_to_recordset(COALESCE(v.allocation,jsonb_build_array(jsonb_build_object('category',v.category,'amount',v.amount)))) part(category text,amount numeric)
       GROUP BY period, flow_date, type, part.category, account_id, account, card
     ), largest AS (
       SELECT date, description, category, account, card, amount, realized FROM visible
       WHERE type = 'expense' AND period = 'primary'
       ORDER BY amount DESC, date DESC, id DESC LIMIT 10
     ), changes AS (
       SELECT p.period, c.date, SUM(c.net) AS net FROM periods p
       JOIN cash c ON c.date BETWEEN p.first_day AND p.last_day GROUP BY p.period, c.date
     )
     SELECT s.today::text,
       (SELECT json_object_agg(p.period, s.seed + COALESCE(
           (SELECT SUM(net) FROM cash WHERE date < p.first_day), 0)) FROM periods p) AS opening,
       COALESCE((SELECT json_agg(g ORDER BY g.date) FROM grouped g), '[]') AS flows,
       COALESCE((SELECT json_agg(c ORDER BY c.date) FROM changes c), '[]') AS changes,
       COALESCE((SELECT json_agg(l ORDER BY l.amount DESC, l.date DESC) FROM largest l), '[]') AS largest,
       COALESCE((SELECT json_agg(n.name ORDER BY n.name) FROM (
           SELECT name FROM cards WHERE user_id = $1
           UNION SELECT card FROM transactions WHERE user_id = $1 AND NOT recurrence_hidden AND NULLIF(card,'') IS NOT NULL
       ) n), '[]') AS cards
     FROM settings s`,
    [userId, start, end, compareStart, compareEnd, account === 'none' ? 0 : account ?? null, card ?? null, scope === 'all'],
  );
  return rows[0];
}
