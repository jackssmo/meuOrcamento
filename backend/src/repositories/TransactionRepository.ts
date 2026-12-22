import { registerSchedule, type Schedule } from './RecurrenceRepository';
import db from '../config/db';
import { Transaction } from '../models/Transaction';
import type { QueryResultRow } from 'pg';

function validatePeriod(month?: number, year?: number) {
  if (month === undefined && year === undefined) return;
  if (!month || !Number.isInteger(month) || month < 1 || month > 12 ||
      !year || !Number.isInteger(year) || year < 1 || year > 9999) {
    throw new Error('Informe mês e ano válidos em conjunto.');
  }
}

export class TransactionRepository {
  async accountBelongsToUser(userId: number, accountId: number): Promise<boolean> {
    const { rows } = await db.query('SELECT id FROM accounts WHERE user_id = $1 AND id = $2', [userId, accountId]);
    return rows.length > 0;
  }

  async cardBelongsToUser(userId: number, cardName: string): Promise<boolean> {
    const { rows } = await db.query<QueryResultRow>(
      'SELECT id FROM cards WHERE user_id = $1 AND name = $2 LIMIT 1',
      [userId, cardName],
    );
    return rows.length > 0;
  }

  private toValues(transaction: Transaction): (number | string | boolean | null | Date)[] {
    return [
      transaction.user_id, transaction.description, transaction.amount, transaction.type,
      transaction.category, transaction.date, transaction.is_fixed ?? false,
      transaction.installments ?? 1, transaction.installment_number ?? 1,
      transaction.recurrence_end_date ?? null, transaction.account_id ?? null,
      transaction.installment_group_id ?? null,
      transaction.card ?? null,
      transaction.is_paid ?? false,
      transaction.billing_day ?? null,
    ];
  }

  async create(transaction: Transaction): Promise<Transaction> {
    const query = `
      INSERT INTO transactions
        (user_id, description, amount, type, category, date, is_fixed, installments, installment_number, recurrence_end_date, account_id, installment_group_id, card, is_paid, billing_day)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
      RETURNING id
    `;
    const { rows } = await db.query<{ id: number }>(query, this.toValues(transaction));
    const row = rows[0];
    if (!row) throw new Error('O banco não retornou o ID da transação criada.');
    return { ...transaction, id: row.id };
  }

  async createMany(transactions: Transaction[], schedule?: Schedule): Promise<Transaction[]> {
    const connection = await db.connect();
    try {
      await connection.query('BEGIN');
      const query = `
        INSERT INTO transactions
          (user_id, description, amount, type, category, date, is_fixed, installments, installment_number, recurrence_end_date, account_id, installment_group_id, card, is_paid, billing_day)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
        RETURNING id
      `;
      const created: Transaction[] = [];
      for (const transaction of transactions) {
        const { rows } = await connection.query<{ id: number }>(query, this.toValues(transaction));
        const row = rows[0];
        if (!row) throw new Error('O banco não retornou o ID da transação criada.');
        created.push({ ...transaction, id: row.id });
      }
      if (schedule) await registerSchedule(connection, created[0]!, created[created.length - 1]!, schedule);
      await connection.query('COMMIT');
      return created;
    } catch (error) {
      await connection.query('ROLLBACK');
      throw error;
    } finally {
      connection.release();
    }
  }

  async findByUserId(userId: number, options: {
    month?: number; year?: number; search?: string; category?: string; card?: string; group?: 'card' | 'category'; type?: 'income' | 'expense';
    status?: 'paid' | 'pending'; account_id?: number | null;
    sort?: 'date' | 'recent'; onlyFirstInstallment?: boolean; recurring?: boolean;
    page: number; pageSize: number;
  }): Promise<{ rows: Transaction[]; total: number }> {
    validatePeriod(options.month, options.year);
    const filters = ['user_id = $1', 'NOT recurrence_hidden'];
    const values: (number | string)[] = [userId];
    if (options.month !== undefined && options.year !== undefined) {
      values.push(options.month, options.year);
      // Legacy user_id columns infer bigint, but migration 009 takes an integer.
      filters.push(`date <@ (SELECT budget_period($1::integer, $${values.length - 1}, $${values.length}))`);
    }
    if (options.search) {
      const search = `%${options.search}%`;
      values.push(search, search, search, search);
      const first = values.length - 3;
      filters.push(`(description ILIKE $${first} OR category ILIKE $${first + 1} OR card ILIKE $${first + 2} OR REPLACE(card, '_', ' ') ILIKE $${first + 3})`);
    }
    if (options.category) {
      values.push(options.category);
      filters.push(`category = $${values.length}`);
    }
    if (options.card) {
      values.push(options.card);
      filters.push(`card = $${values.length}`);
    }
    if (options.account_id === null) {
      filters.push('NOT EXISTS (SELECT 1 FROM accounts a WHERE a.id = transactions.account_id AND a.user_id = $1)');
    } else if (options.account_id !== undefined) {
      values.push(options.account_id);
      filters.push(`account_id = $${values.length}`);
    }
    if (options.type) {
      values.push(options.type);
      filters.push(`type = $${values.length}`);
    }
    if (options.status === 'paid') {
      filters.push("type = 'expense' AND is_paid IS TRUE");
    } else if (options.status === 'pending') {
      filters.push("type = 'expense' AND is_paid IS NOT TRUE");
    }
    if (options.recurring) filters.push('is_fixed IS TRUE');
    if (options.onlyFirstInstallment) {
      filters.push("(type = 'income' OR is_fixed IS TRUE OR installment_number = 1 OR installment_number IS NULL)");
    }
    const where = filters.join(' AND ');
    const offset = (options.page - 1) * options.pageSize;
    const orderBy = options.sort === 'recent'
      ? 'created_at DESC, id DESC'
      : options.group === 'card'
        ? "CASE WHEN card IS NULL OR card = '' THEN 1 ELSE 0 END, card ASC, date DESC, id DESC"
        : options.group === 'category'
          ? 'category ASC, date DESC, id DESC'
          : 'date DESC, id DESC';
    const paginationValues = [...values, options.pageSize, offset];
    const { rows } = await db.query<QueryResultRow>(
      `SELECT transactions.*, (SELECT a.name FROM accounts a
          WHERE a.id = transactions.account_id AND a.user_id = transactions.user_id) AS account_name
       FROM transactions WHERE ${where} ORDER BY ${orderBy} LIMIT $${paginationValues.length - 1} OFFSET $${paginationValues.length}`,
      paginationValues,
    );
    const { rows: countRows } = await db.query<QueryResultRow>(
      `SELECT COUNT(*) AS total FROM transactions WHERE ${where}`, values,
    );
    const transactions = rows.map((row) => ({
      ...row,
      is_paid: Boolean(row.is_paid),
    })) as Transaction[];
    return { rows: transactions, total: Number(countRows[0]?.total ?? 0) };
  }

  async findById(id: number): Promise<Transaction | null> {
    const { rows } = await db.query<QueryResultRow>(
      'SELECT * FROM transactions WHERE id = $1 AND NOT recurrence_hidden',
      [id],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      ...row,
      is_paid: Boolean(row.is_paid),
    } as Transaction;
  }

  async update(id: number, transaction: Transaction): Promise<void> {
    await db.query(
      `UPDATE transactions
       SET description = $1, amount = $2, type = $3, category = $4, date = $5, card = $6, is_paid = $7,
           billing_day = CASE WHEN date = $5::date THEN billing_day ELSE NULL END,
           account_id = CASE WHEN $10::boolean THEN $11::int ELSE account_id END
       WHERE id = $8 AND user_id = $9`,
      [
        transaction.description,
        transaction.amount,
        transaction.type,
        transaction.category,
        transaction.date,
        transaction.card ?? null,
        transaction.is_paid ?? false,
        id,
        transaction.user_id,
        transaction.account_id !== undefined,
        transaction.account_id ?? null,
      ],
    );
  }

  async updatePaymentStatus(id: number, userId: number, isPaid?: boolean): Promise<boolean> {
    const { rows } = await db.query<{ is_paid: boolean }>(
      `UPDATE transactions SET is_paid = COALESCE($1::boolean, NOT is_paid)
       WHERE id = $2 AND user_id = $3 AND NOT recurrence_hidden AND type = 'expense' RETURNING is_paid`,
      [isPaid ?? null, id, userId],
    );
    if (!rows[0]) throw new Error('Despesa não encontrada.');
    return rows[0].is_paid;
  }

  async updateSeries(
    existingTransaction: Transaction,
    transaction: Transaction,
  ): Promise<void> {
    if (existingTransaction.id === undefined || transaction.id === undefined) {
      throw new Error('Transação inválida para atualização.');
    }

    const installmentNumber = existingTransaction.installment_number ?? 1;
    const baseDescription = existingTransaction.is_fixed && Number(existingTransaction.installments) === 1
      ? transaction.description : transaction.description.replace(/\s\(\d+\/\d+\)$/, '');
    // pg returns DECIMAL as text. A metadata edit must preserve each row's cents.
    const newAmount = Number(existingTransaction.amount) === transaction.amount
      ? null
      : transaction.amount;
    await db.query(
      `WITH rule AS (
         UPDATE recurrences
         SET description=$1, amount=COALESCE($2::numeric,amount), category=$3, card=$4,
             account_id=CASE WHEN $11::boolean THEN $12::int ELSE account_id END,
             start_date=CASE WHEN $6=1 THEN $5::date ELSE start_date END,
             anchor_date=CASE WHEN $5::date=$10::date THEN anchor_date ELSE $5::date END,
             anchor_number=CASE WHEN $5::date=$10::date THEN anchor_number ELSE $6::int END
         WHERE user_id=$8 AND id=$9 AND type=$13 AND $14::boolean
         RETURNING frequency
       )
       UPDATE transactions
       SET description = CASE WHEN is_fixed AND installments=1 THEN $1
                         ELSE $1 || ' (' || installment_number::text || '/' || installments::text || ')' END,
           amount = COALESCE($2::numeric, amount),
           category = $3,
           card = $4,
           account_id = CASE WHEN $11::boolean THEN $12::int ELSE account_id END,
           billing_day = CASE WHEN is_fixed OR $5::date = $10::date THEN billing_day
                              ELSE EXTRACT(DAY FROM $5::date) END,
           recurrence_hidden = CASE WHEN is_fixed AND $5::date <> $10::date AND recurrence_end_date IS NOT NULL
             THEN recurrence_on($5::date, COALESCE((SELECT frequency FROM rule), 'monthly'), installment_number::int - $6::int, type='income')
                  > recurrence_end_date
             ELSE recurrence_hidden END,
           date = CASE WHEN $5::date = $10::date THEN date
                       WHEN is_fixed THEN recurrence_on($5::date, COALESCE((SELECT frequency FROM rule), 'monthly'),
                           installment_number::int - $6::int, type='income')
                       ELSE ($5::date + ((installment_number - $6) * INTERVAL '1 month'))::date END,
           is_paid = CASE WHEN installment_number = $6 THEN $7 ELSE is_paid END
       WHERE user_id = $8 AND installment_group_id = $9
         AND type::text = $13 AND is_fixed = $14
         AND installment_number >= $6 AND NOT recurrence_hidden
         AND (NOT is_fixed OR type = 'income' OR id = $15 OR is_paid IS NOT TRUE)`,
      [
        baseDescription,
        newAmount,
        transaction.category,
        transaction.card ?? null,
        transaction.date,
        installmentNumber,
        transaction.is_paid ?? false,
        transaction.user_id,
        existingTransaction.installment_group_id,
        existingTransaction.date,
        transaction.account_id !== undefined,
        transaction.account_id ?? null,
        existingTransaction.type,
        Boolean(existingTransaction.is_fixed),
        existingTransaction.id,
      ],
    );
  }

  async delete(id: number, userId: number): Promise<void> {
    await db.query('DELETE FROM transactions WHERE id = $1 AND user_id = $2', [id, userId]);
  }

  async deleteInstallmentSeries(userId: number, transaction: Transaction): Promise<void> {
    await db.query(
      `DELETE FROM transactions
       WHERE user_id = $1 AND installment_group_id = $2
         AND type = 'expense' AND is_fixed IS FALSE`,
      [userId, transaction.installment_group_id],
    );
  }

  async deleteRecurringFromOccurrence(userId: number, transaction: Transaction): Promise<void> {
    await db.query(
      `WITH stopped AS (
         UPDATE recurrences SET ended=true, account_id=NULL, end_date=GREATEST(start_date,$6::date-1)
         WHERE user_id=$1 AND id=$2 AND type=$3
       )
       DELETE FROM transactions
       WHERE user_id = $1 AND installment_group_id = $2 AND type::text = $3 AND is_fixed IS TRUE
         AND installment_number >= $4
         AND (type = 'income' OR id = $5 OR is_paid IS NOT TRUE)`,
      [userId, transaction.installment_group_id, transaction.type, transaction.installment_number, transaction.id, transaction.date],
    );
  }

  async getSummary(userId: number, month?: number, year?: number) {
    validatePeriod(month, year);

    // All amounts stay NUMERIC in PostgreSQL until the API response.
    const { rows } = await db.query<QueryResultRow>(
      `WITH entries AS (
         SELECT type, amount, is_paid, EXISTS (
             SELECT 1 FROM accounts a WHERE a.user_id = $1 AND a.id = transactions.account_id
           ) AS assigned,
           ($2::int IS NULL OR date <@ (SELECT budget_period($1::integer, $2, $3))) AS in_period,
           CASE WHEN type = 'income' THEN amount ELSE -amount END AS net,
           date <= (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date
             AND (type = 'income' OR is_paid IS TRUE) AS realized
         FROM transactions WHERE user_id = $1 AND NOT recurrence_hidden
       )
       SELECT
         SUM(amount) FILTER (WHERE in_period AND type = 'income') AS income,
         SUM(amount) FILTER (WHERE in_period AND type = 'expense') AS expense,
         SUM(amount) FILTER (WHERE in_period AND type = 'expense' AND is_paid IS TRUE) AS paid,
         SUM(amount) FILTER (WHERE in_period AND type = 'expense' AND is_paid IS NOT TRUE) AS pending,
         SUM(net) FILTER (WHERE in_period) AS projected,
         SUM(net) FILTER (WHERE in_period AND realized) AS realized,
         COALESCE((SELECT SUM(initial_balance) FROM accounts WHERE user_id = $1), 0)
           + COALESCE(SUM(net) FILTER (WHERE realized), 0) AS current_balance,
         SUM(net) FILTER (WHERE realized AND NOT assigned) AS unassigned_balance
       FROM entries`,
      [userId, month ?? null, year ?? null],
    );
    const row = rows[0]!;
    const projectedBalance = Number(row.projected ?? 0);
    return {
      totalIncome: Number(row.income ?? 0),
      totalExpense: Number(row.expense ?? 0),
      paidExpense: Number(row.paid ?? 0),
      pendingExpense: Number(row.pending ?? 0),
      balance: projectedBalance, // Compatibility with earlier clients.
      projectedBalance,
      realizedBalance: Number(row.realized ?? 0),
      currentBalance: Number(row.current_balance ?? 0),
      unassignedBalance: Number(row.unassigned_balance ?? 0),
    };
  }
}
