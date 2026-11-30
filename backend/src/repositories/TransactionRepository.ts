import db from '../config/db';
import { Transaction } from '../models/Transaction';
import type { QueryResultRow } from 'pg';

export class TransactionRepository {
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
    ];
  }

  async create(transaction: Transaction): Promise<Transaction> {
    const query = `
      INSERT INTO transactions
        (user_id, description, amount, type, category, date, is_fixed, installments, installment_number, recurrence_end_date, account_id, installment_group_id, card, is_paid)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
      RETURNING id
    `;
    const { rows } = await db.query<{ id: number }>(query, this.toValues(transaction));
    const row = rows[0];
    if (!row) throw new Error('O banco não retornou o ID da transação criada.');
    return { ...transaction, id: row.id };
  }

  async createMany(transactions: Transaction[]): Promise<Transaction[]> {
    const connection = await db.connect();
    try {
      await connection.query('BEGIN');
      const query = `
        INSERT INTO transactions
          (user_id, description, amount, type, category, date, is_fixed, installments, installment_number, recurrence_end_date, account_id, installment_group_id, card, is_paid)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
        RETURNING id
      `;
      const created: Transaction[] = [];
      for (const transaction of transactions) {
        const { rows } = await connection.query<{ id: number }>(query, this.toValues(transaction));
        const row = rows[0];
        if (!row) throw new Error('O banco não retornou o ID da transação criada.');
        created.push({ ...transaction, id: row.id });
      }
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
    status?: 'paid' | 'pending';
    sort?: 'date' | 'recent'; onlyFirstInstallment?: boolean;
    page: number; pageSize: number;
  }): Promise<{ rows: Transaction[]; total: number }> {
    const filters = ['user_id = $1'];
    const values: (number | string)[] = [userId];
    if (options.month !== undefined && options.year !== undefined) {
      values.push(options.month, options.year);
      filters.push(`EXTRACT(MONTH FROM date) = $${values.length - 1}`, `EXTRACT(YEAR FROM date) = $${values.length}`);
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
    if (options.type) {
      values.push(options.type);
      filters.push(`type = $${values.length}`);
    }
    if (options.status === 'paid') {
      filters.push('is_paid IS TRUE');
    } else if (options.status === 'pending') {
      filters.push("type = 'expense' AND is_paid IS NOT TRUE");
    }
    if (options.onlyFirstInstallment) {
      filters.push("(type = 'income' OR installment_number = 1 OR installment_number IS NULL)");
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
      `SELECT * FROM transactions WHERE ${where} ORDER BY ${orderBy} LIMIT $${paginationValues.length - 1} OFFSET $${paginationValues.length}`,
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
      'SELECT * FROM transactions WHERE id = $1',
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
       SET description = $1, amount = $2, type = $3, category = $4, date = $5, card = $6, is_paid = $7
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
      ],
    );
  }

  async updatePaymentStatus(id: number, userId: number, isPaid: boolean): Promise<boolean> {
    const result = await db.query(
      'UPDATE transactions SET is_paid = $1 WHERE id = $2 AND user_id = $3',
      [isPaid, id, userId],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async updateInstallmentSeries(
    existingTransaction: Transaction,
    transaction: Transaction,
  ): Promise<void> {
    if (existingTransaction.id === undefined || transaction.id === undefined) {
      throw new Error('Transação inválida para atualização.');
    }

    const totalInstallments = existingTransaction.installments ?? 1;
    const installmentNumber = existingTransaction.installment_number ?? 1;
    const baseDescription = transaction.description.replace(/\s\(\d+\/\d+\)$/, '');
    const query = `
      UPDATE transactions
      SET description = $1 || ' (' || installment_number::text || '/' || installments::text || ')',
          amount = $2,
          type = $3,
          category = $4,
          card = $5,
          date = ($7::date + ((installment_number - $6) * INTERVAL '1 month'))::date,
          is_paid = CASE WHEN installment_number = $8 THEN $9 ELSE is_paid END
      WHERE user_id = $10
        AND type = 'expense'
        AND is_fixed IS FALSE
        AND installments = $11
        AND installment_number >= $12
        AND (
          ($13::varchar IS NOT NULL AND installment_group_id = $14)
          OR (
            $15::varchar IS NULL
            AND description ILIKE $16
            AND category = $17
            AND amount = $18
          )
        )
    `;

    await db.query(query, [
      baseDescription,
      transaction.amount,
      transaction.type,
      transaction.category,
      transaction.card ?? null,
      installmentNumber,
      transaction.date,
      installmentNumber,
      transaction.is_paid ?? false,
      transaction.user_id,
      totalInstallments,
      installmentNumber,
      existingTransaction.installment_group_id ?? null,
      existingTransaction.installment_group_id ?? null,
      existingTransaction.installment_group_id ?? null,
      `${existingTransaction.description.replace(/\s\(\d+\/\d+\)$/, '')} (%/${totalInstallments})`,
      existingTransaction.category,
      existingTransaction.amount,
    ]);
  }

  async delete(id: number, userId: number): Promise<void> {
    await db.query('DELETE FROM transactions WHERE id = $1 AND user_id = $2', [id, userId]);
  }

  async deleteInstallmentSeries(userId: number, transaction: Transaction): Promise<void> {
    const baseDescription = transaction.description.replace(/\s\(\d+\/\d+\)$/, '');
    const installments = transaction.installments ?? 1;
    await db.query(
      `DELETE FROM transactions
       WHERE user_id = $1
         AND type = 'expense'
         AND is_fixed IS FALSE
         AND installments = $2
         AND (
           ($3::varchar IS NOT NULL AND installment_group_id = $4)
           OR (
             $5::varchar IS NULL
             AND category = $6
             AND amount = $7
             AND description ILIKE $8
           )
         )`,
      [
        userId,
        installments,
        transaction.installment_group_id ?? null,
        transaction.installment_group_id ?? null,
        transaction.installment_group_id ?? null,
        transaction.category,
        transaction.amount,
        `${baseDescription} (%/${installments})`,
      ],
    );
  }

  async deleteFixedIncomeFromDate(userId: number, transaction: Transaction): Promise<void> {
    if (transaction.id === undefined) {
      throw new Error('Transação inválida para exclusão.');
    }
    const baseDescription = transaction.description.replace(/\s\(\d+\/12\)$/, '');
    await db.query(
      `DELETE FROM transactions
       WHERE user_id = $1
         AND date >= $2
         AND (
           id = $3
           OR (
             type = 'income'
             AND is_fixed IS TRUE
             AND (
               ($4::varchar IS NOT NULL AND installment_group_id = $5)
               OR (
                 $6::varchar IS NULL
                 AND category = $7
                 AND amount = $8
                 AND description ILIKE $9
               )
             )
           )
         )`,
      [
        userId,
        transaction.date,
        transaction.id,
        transaction.installment_group_id ?? null,
        transaction.installment_group_id ?? null,
        transaction.installment_group_id ?? null,
        transaction.category,
        transaction.amount,
        `${baseDescription} (%/12)`,
      ],
    );
  }

  async getSummary(userId: number, month?: number, year?: number): Promise<{
    totalIncome: number;
    totalExpense: number;
    paidExpense: number;
    pendingExpense: number;
    balance: number;
    realizedBalance: number;
  }> {
    const period = month !== undefined && year !== undefined
      ? ' AND EXTRACT(MONTH FROM date) = $2 AND EXTRACT(YEAR FROM date) = $3'
      : '';
    const query = `
      SELECT
        COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) AS "totalIncome",
        COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS "totalExpense",
        COALESCE(SUM(CASE WHEN type = 'expense' AND is_paid IS TRUE THEN amount ELSE 0 END), 0) AS "paidExpense",
        COALESCE(SUM(CASE WHEN type = 'expense' AND is_paid IS NOT TRUE THEN amount ELSE 0 END), 0) AS "pendingExpense",
        COALESCE(SUM(CASE WHEN date <= CURRENT_DATE AND type = 'income' THEN amount
          WHEN date <= CURRENT_DATE AND type = 'expense' THEN -amount ELSE 0 END), 0) AS "realizedBalance"
      FROM transactions
      WHERE user_id = $1${period}
    `;

    const values = month !== undefined && year !== undefined ? [userId, month, year] : [userId];
    const { rows } = await db.query<QueryResultRow>(query, values);
    const row = rows[0];
    const totalIncome = Number(row?.totalIncome) || 0;
    const totalExpense = Number(row?.totalExpense) || 0;
    const paidExpense = Number(row?.paidExpense) || 0;
    const pendingExpense = Number(row?.pendingExpense) || 0;
    const balance = totalIncome - totalExpense;
    const realizedBalance = Number(row?.realizedBalance) || 0;

    return {
      totalIncome,
      totalExpense,
      paidExpense,
      pendingExpense,
      balance,
      realizedBalance,
    };
  }
}
