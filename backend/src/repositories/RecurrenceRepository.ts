import db from '../config/db';
import type { PoolClient } from 'pg';
import type { Transaction } from '../models/Transaction';
import type { TransactionInput } from '../validators/transaction.schema';

type Connection = Pick<PoolClient, 'query'>;
export type Schedule = Pick<TransactionInput, 'frequency' | 'recurrence_end_date' | 'subscription' | 'reminder_days'>;

export async function registerSchedule(connection: Connection, first: Transaction, last: Transaction, rule: Schedule) {
  // Older clients generated a finite set of monthly salaries in one request.
  const legacy = !rule.frequency;
  await connection.query(
    `INSERT INTO recurrences (user_id,id,type,description,category,amount,account_id,card,frequency,
       start_date,anchor_date,end_date,next_number,subscription,reminder_days,ended)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10,$11,$12,$13,$14,$15)`,
    [first.user_id, first.installment_group_id, first.type,
      legacy ? first.description.replace(/\s\(\d+\/\d+\)$/, '') : first.description,
      first.category, first.amount, first.account_id ?? null, first.card ?? null, rule.frequency ?? 'monthly',
      first.date, legacy ? last.date : rule.recurrence_end_date ?? null, (last.installment_number ?? 1) + 1,
      rule.subscription ?? false, rule.reminder_days ?? null, legacy],
  );
  if (!legacy) await extendSchedules(first.user_id, undefined, connection, first.installment_group_id);
}

// Lock before reading the cursor. Deleted occurrences never reappear, even
// when the dashboard requests transactions, balances and reports concurrently.
export async function extendSchedules(userId: number, year?: number, connection: Connection = db, id?: string | null) {
  await connection.query(
    `WITH horizon AS (
       SELECT greatest(((CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date + interval '13 months')::date,
                       make_date($2::int,12,31)) AS until_day
     ), locked AS MATERIALIZED (
       -- Legacy databases use an enum, fresh installs use varchar. Convert once
       -- per schedule using the actual column type of the target table.
       SELECT r.*, (jsonb_populate_record(NULL::transactions, jsonb_build_object('type', r.type))).type AS entry_type,
              least(greatest(h.until_day, (r.start_date + interval '13 months')::date), r.end_date) AS last_day
       FROM recurrences r CROSS JOIN horizon h
       WHERE r.user_id=$1 AND NOT r.paused AND NOT r.ended AND ($3::text IS NULL OR r.id=$3)
         AND recurrence_on(r.anchor_date,r.frequency,r.next_number-r.anchor_number,r.type='income')
             <= least(greatest(h.until_day, (r.start_date + interval '13 months')::date),r.end_date)
       ORDER BY r.id FOR UPDATE OF r
     ), occurrences AS MATERIALIZED (
       SELECT r.*, n, d.charge_date
       FROM locked r
       CROSS JOIN LATERAL generate_series(r.next_number, r.anchor_number +
         (r.last_day-r.anchor_date) / CASE r.frequency WHEN 'weekly' THEN 7 WHEN 'biweekly' THEN 14
            WHEN 'monthly' THEN 27 ELSE 365 END + 2) n
       CROSS JOIN LATERAL (SELECT recurrence_on(r.anchor_date,r.frequency,n-r.anchor_number,r.type='income') AS charge_date) d
       WHERE d.charge_date <= r.last_day
     ), inserted AS (
       INSERT INTO transactions (user_id,description,amount,type,category,date,is_fixed,installments,
         installment_number,installment_group_id,account_id,card,is_paid,recurrence_end_date)
       SELECT user_id,description,amount,entry_type,category,charge_date,true,1,n,id,account_id,card,type='income',end_date
       FROM occurrences WHERE resume_date IS NULL OR charge_date >= resume_date
       ORDER BY id,n
     )
     UPDATE recurrences r SET next_number=o.last_number+1
     FROM (SELECT id,max(n) AS last_number FROM occurrences GROUP BY id) o
     WHERE r.user_id=$1 AND r.id=o.id`,
    [userId, year ?? null, id ?? null],
  );
}

export async function setPaused(userId: number, id: string, paused: boolean) {
  const { rows } = await db.query(
    `WITH today AS (SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date AS day),
     changed AS (
       UPDATE recurrences SET paused=$3, resume_date=CASE WHEN $3 THEN NULL ELSE today.day END
       FROM today WHERE user_id=$1 AND id=$2 AND paused <> $3
       RETURNING id,today.day
     ), changed_entries AS (
       UPDATE transactions t SET recurrence_hidden=$3 FROM changed c
       WHERE t.user_id=$1 AND t.installment_group_id=c.id AND t.is_fixed
         AND t.date >= c.day AND (t.recurrence_end_date IS NULL OR t.date <= t.recurrence_end_date)
         AND (t.type='income' OR NOT t.is_paid)
     ) SELECT id FROM recurrences WHERE user_id=$1 AND id=$2`, [userId,id,paused],
  );
  return rows.length > 0;
}
