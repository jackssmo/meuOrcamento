import { Response } from 'express';
import db from '../config/db';
import { AuthRequest } from '../middleware/auth.middleware';
import type { QueryResultRow } from 'pg';
import { financialSchemas, FinancialResource } from '../validators/financial.schema';

type Resource = 'cards' | 'accounts' | 'categories' | 'budgets' | 'goals';

const resourceConfig = {
  cards: {
    table: 'cards',
    columns: ['name', 'credit_limit'],
    required: ['name'],
  },
  accounts: {
    table: 'accounts',
    columns: ['name', 'type', 'initial_balance', 'credit_limit', 'closing_day', 'due_day'],
    required: ['name', 'type'],
  },
  categories: {
    table: 'categories',
    columns: ['name', 'type', 'color'],
    required: ['name', 'type'],
  },
  budgets: {
    table: 'budgets',
    columns: ['category', 'month', 'year', 'amount'],
    required: ['category', 'month', 'year', 'amount'],
  },
  goals: {
    table: 'goals',
    columns: ['name', 'target_amount', 'current_amount', 'deadline'],
    required: ['name', 'target_amount'],
  },
} as const;

function getUserId(req: AuthRequest): number | null {
  return req.user?.id ?? null;
}

function parseResourceBody(resource: Resource, body: unknown, partial = false): Record<string, unknown> {
  const schema = financialSchemas[resource as FinancialResource];
  const result = (partial ? schema.partial() : schema).safeParse(body);
  if (!result.success) {
    throw result.error;
  }
  return result.data;
}

export class FinancialController {
  async list(resource: Resource, req: AuthRequest, res: Response): Promise<Response> {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ error: 'Usuário não autenticado.' });

    if (resource === 'cards') {
      const { rows } = await db.query<QueryResultRow>(
        `SELECT 
           c.id,
           c.user_id,
           c.name,
           CAST(COALESCE(c.credit_limit, 0) AS DECIMAL(12,2)) AS credit_limit,
           c.created_at,
           COALESCE(SUM(CASE WHEN t.type = 'expense' AND t.is_paid IS NOT TRUE THEN t.amount ELSE 0 END), 0) AS used_limit
         FROM cards c
         LEFT JOIN transactions t 
           ON t.user_id = c.user_id 
           AND t.card = c.name 
           AND t.type = 'expense' 
           AND t.is_paid IS NOT TRUE
         WHERE c.user_id = $1
         GROUP BY c.id, c.user_id, c.name, c.credit_limit, c.created_at
         ORDER BY c.id DESC`,
        [userId],
      );
      const formatted = rows.map((r) => {
        const limit = Number(r.credit_limit) || 0;
        const used = Number(r.used_limit) || 0;
        return {
          ...r,
          credit_limit: limit,
          used_limit: used,
          available_limit: limit - used,
        };
      });
      return res.status(200).json(formatted);
    }

    const { table } = resourceConfig[resource];
    const { rows } = await db.query<QueryResultRow>(
      `SELECT * FROM ${table} WHERE user_id = $1 ORDER BY id DESC`,
      [userId],
    );
    return res.status(200).json(rows);
  }

  async create(resource: Resource, req: AuthRequest, res: Response): Promise<Response> {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ error: 'Usuário não autenticado.' });
    const config = resourceConfig[resource];
    let body: Record<string, unknown>;
    try {
      body = parseResourceBody(resource, req.body);
    } catch (error) {
      throw error;
    }

    const values = config.columns.map((column) => body[column] ?? null);
    const placeholders = config.columns.map((_, index) => `$${index + 2}`).join(', ');
    const { rows: insertedRows } = await db.query<{ id: number }>(
      `INSERT INTO ${config.table} (user_id, ${config.columns.join(', ')}) VALUES ($1, ${placeholders}) RETURNING id`,
      [userId, ...values],
    );
    const inserted = insertedRows[0];
    if (!inserted) throw new Error('O banco não retornou o ID do registro criado.');

    if (resource === 'cards') {
      const { rows } = await db.query<QueryResultRow>(
        `SELECT 
           c.id,
           c.user_id,
           c.name,
           CAST(COALESCE(c.credit_limit, 0) AS DECIMAL(12,2)) AS credit_limit,
           c.created_at,
           COALESCE(SUM(CASE WHEN t.type = 'expense' AND t.is_paid IS NOT TRUE THEN t.amount ELSE 0 END), 0) AS used_limit
         FROM cards c
         LEFT JOIN transactions t 
           ON t.user_id = c.user_id 
           AND t.card = c.name 
           AND t.type = 'expense' 
           AND t.is_paid IS NOT TRUE
         WHERE c.id = $1 AND c.user_id = $2
         GROUP BY c.id, c.user_id, c.name, c.credit_limit, c.created_at`,
        [inserted.id, userId],
      );
      const row = rows[0];
      if (row) {
        const limit = Number(row.credit_limit) || 0;
        const used = Number(row.used_limit) || 0;
        return res.status(201).json({
          ...row,
          credit_limit: limit,
          used_limit: used,
          available_limit: limit - used,
        });
      }
    }

    const { rows } = await db.query<QueryResultRow>(
      `SELECT * FROM ${config.table} WHERE id = $1 AND user_id = $2`,
      [inserted.id, userId],
    );
    return res.status(201).json(rows[0]);
  }

  async update(resource: Resource, req: AuthRequest, res: Response): Promise<Response> {
    const userId = getUserId(req);
    const id = Number(req.params.id);
    if (!userId) return res.status(401).json({ error: 'Usuário não autenticado.' });
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID inválido.' });
    const config = resourceConfig[resource];
    const body = parseResourceBody(resource, req.body, true);
    const assignments = config.columns.filter((column) => body[column] !== undefined);
    if (assignments.length === 0) return res.status(400).json({ error: 'Nenhum campo para atualizar.' });
    let previousCardName: string | null = null;
    if (resource === 'cards' && assignments.includes('name')) {
      const { rows: cardRows } = await db.query<QueryResultRow>(
        'SELECT name FROM cards WHERE id = $1 AND user_id = $2',
        [id, userId],
      );
      previousCardName = cardRows[0]?.name ?? null;
    }
    const values = assignments.map((column) => body[column]) as (string | number | null)[];
    const assignmentSql = assignments.map((column, index) => `${column} = $${index + 1}`).join(', ');
    const result = await db.query(
      `UPDATE ${config.table} SET ${assignmentSql} WHERE id = $${values.length + 1} AND user_id = $${values.length + 2}`,
      [...values, id, userId],
    );
    if ((result.rowCount ?? 0) === 0) return res.status(404).json({ error: 'Registro não encontrado.' });
    if (resource === 'cards' && previousCardName !== null && body.name !== previousCardName) {
      await db.query(
        'UPDATE transactions SET card = $1 WHERE user_id = $2 AND card = $3',
        [body.name as string, userId, previousCardName],
      );
    }
    if (resource === 'cards') {
      const { rows } = await db.query<QueryResultRow>(
        `SELECT 
           c.id,
           c.user_id,
           c.name,
           CAST(COALESCE(c.credit_limit, 0) AS DECIMAL(12,2)) AS credit_limit,
           c.created_at,
           COALESCE(SUM(CASE WHEN t.type = 'expense' AND t.is_paid IS NOT TRUE THEN t.amount ELSE 0 END), 0) AS used_limit
         FROM cards c
         LEFT JOIN transactions t 
           ON t.user_id = c.user_id 
           AND t.card = c.name 
           AND t.type = 'expense' 
           AND t.is_paid IS NOT TRUE
         WHERE c.id = $1 AND c.user_id = $2
         GROUP BY c.id, c.user_id, c.name, c.credit_limit, c.created_at`,
        [id, userId],
      );
      const row = rows[0];
      if (row) {
        const limit = Number(row.credit_limit) || 0;
        const used = Number(row.used_limit) || 0;
        return res.status(200).json({
          ...row,
          credit_limit: limit,
          used_limit: used,
          available_limit: limit - used,
        });
      }
      return res.status(200).json(rows[0]);
    }
    return res.status(204).send();
  }

  async remove(resource: Resource, req: AuthRequest, res: Response): Promise<Response> {
    const userId = getUserId(req);
    const id = Number(req.params.id);
    if (!userId) return res.status(401).json({ error: 'Usuário não autenticado.' });
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID inválido.' });
    const { table } = resourceConfig[resource];
    const result = await db.query(
      `DELETE FROM ${table} WHERE id = $1 AND user_id = $2`,
      [id, userId],
    );
    if ((result.rowCount ?? 0) === 0) return res.status(404).json({ error: 'Registro não encontrado.' });
    return res.status(204).send();
  }

  async report(req: AuthRequest, res: Response): Promise<Response> {
    const userId = getUserId(req);
    const month = Number(req.query.month);
    const year = Number(req.query.year);
    if (!userId) return res.status(401).json({ error: 'Usuário não autenticado.' });
    if (!Number.isInteger(year)) {
      return res.status(400).json({ error: 'Informe um ano válido.' });
    }
    if (!req.query.month) {
      const { rows: monthlyRows } = await db.query<QueryResultRow>(
        `SELECT EXTRACT(MONTH FROM date)::int AS month, SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END) AS income,
          SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END) AS expense
         FROM transactions WHERE user_id = $1 AND EXTRACT(YEAR FROM date) = $2
         GROUP BY EXTRACT(MONTH FROM date) ORDER BY month`,
        [userId, year],
      );
      return res.status(200).json({ monthly: monthlyRows });
    }
    if (!Number.isInteger(month) || month < 1 || month > 12) {
      return res.status(400).json({ error: 'Informe um mês válido.' });
    }
    const { rows: categoryRows } = await db.query<QueryResultRow>(
      `SELECT category, type, SUM(amount) AS total
       FROM transactions
       WHERE user_id = $1 AND EXTRACT(MONTH FROM date) = $2 AND EXTRACT(YEAR FROM date) = $3
       GROUP BY category, type ORDER BY total DESC`,
      [userId, month, year],
    );
    const { rows: dailyRows } = await db.query<QueryResultRow>(
      `SELECT DATE(date) AS date, type, SUM(amount) AS total
       FROM transactions
       WHERE user_id = $1 AND EXTRACT(MONTH FROM date) = $2 AND EXTRACT(YEAR FROM date) = $3
       GROUP BY DATE(date), type ORDER BY date`,
      [userId, month, year],
    );
    const { rows: cardRows } = await db.query<QueryResultRow>(
      `SELECT 
         COALESCE(NULLIF(TRIM(card), ''), 'Sem cartão') AS card, 
         SUM(amount) AS total,
         SUM(CASE WHEN is_paid IS TRUE THEN amount ELSE 0 END) AS paid_total,
         SUM(CASE WHEN is_paid IS NOT TRUE THEN amount ELSE 0 END) AS unpaid_total
       FROM transactions
       WHERE user_id = $1 AND EXTRACT(MONTH FROM date) = $2 AND EXTRACT(YEAR FROM date) = $3 AND type = 'expense'
         AND NULLIF(TRIM(card), '') IS NOT NULL
       GROUP BY COALESCE(NULLIF(TRIM(card), ''), 'Sem cartão')
       ORDER BY total DESC`,
      [userId, month, year],
    );
    return res.status(200).json({ byCategory: categoryRows, byCard: cardRows, daily: dailyRows });
  }

  /**
   * Paga a fatura de um cartão: marca todas as despesas do cartão
   * no mês/ano indicado como is_paid = true.
   */
  async payCardBill(req: AuthRequest, res: Response): Promise<Response> {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ error: 'Usuário não autenticado.' });

    const cardId = Number(req.params.id);
    if (!Number.isInteger(cardId) || cardId <= 0) {
      return res.status(400).json({ error: 'ID do cartão inválido.' });
    }

    const month = Number(req.body?.month);
    const year = Number(req.body?.year);

    if (!Number.isInteger(month) || month < 1 || month > 12) {
      return res.status(400).json({ error: 'Informe um mês válido (1–12).' });
    }
    if (!Number.isInteger(year) || year < 2000) {
      return res.status(400).json({ error: 'Informe um ano válido.' });
    }

    // Garante que o cartão pertence ao usuário
    const { rows: cardRows } = await db.query<QueryResultRow>(
      'SELECT id, name FROM cards WHERE id = $1 AND user_id = $2 LIMIT 1',
      [cardId, userId],
    );
    const card = cardRows[0];
    if (!card) {
      return res.status(404).json({ error: 'Cartão não encontrado.' });
    }
    const cardName = card.name as string;

    // Conta quantas despesas serão afetadas
    const { rows: countRows } = await db.query<QueryResultRow>(
      `SELECT COUNT(*) AS total, SUM(amount) AS total_amount
       FROM transactions
       WHERE user_id = $1 AND card = $2 AND type = 'expense'
         AND EXTRACT(MONTH FROM date) = $3 AND EXTRACT(YEAR FROM date) = $4
         AND is_paid IS NOT TRUE`,
      [userId, cardName, month, year],
    );
    const count = Number(countRows[0]?.total ?? 0);
    const totalAmount = Number(countRows[0]?.total_amount ?? 0);

    if (count === 0) {
      return res.status(200).json({
        message: `Nenhuma despesa pendente do cartão "${cardName}" em ${month}/${year}.`,
        updated: 0,
        totalAmount: 0,
      });
    }

    // Marca todas como pagas
    const result = await db.query(
      `UPDATE transactions
       SET is_paid = TRUE
       WHERE user_id = $1 AND card = $2 AND type = 'expense'
         AND EXTRACT(MONTH FROM date) = $3 AND EXTRACT(YEAR FROM date) = $4
         AND is_paid IS NOT TRUE`,
      [userId, cardName, month, year],
    );

    return res.status(200).json({
      message: `Fatura de "${cardName}" (${month}/${year}) paga com sucesso!`,
      updated: result.rowCount ?? 0,
      totalAmount,
    });
  }
}
