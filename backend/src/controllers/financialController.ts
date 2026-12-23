import { budgetDate, budgetSpan, inBudgetPeriod } from '../repositories/budgetPeriod';
import { Response } from 'express';
import { readAccounts, removeAccount } from '../repositories/AccountRepository';
import { createGoal, updateGoal, moveGoalFunds, readGoalHistory, type MovementKind } from '../repositories/GoalRepository';
import db from '../config/db';
import { AuthRequest } from '../middleware/auth.middleware';
import type { QueryResultRow } from 'pg';
import { cardPatch, financialSchemas, FinancialResource, goalPatch, goalMovementSchema } from '../validators/financial.schema';

type Resource = 'cards' | 'accounts' | 'categories' | 'budgets' | 'goals';

const resourceConfig = {
  cards: {
    table: 'cards',
    columns: ['name', 'credit_limit', 'closing_day', 'due_day'],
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
    columns: ['category', 'month', 'year', 'amount', 'rollover'],
    required: ['category', 'month', 'year', 'amount'],
  },
  goals: { table: 'goals' },
} as const;

function getUserId(req: AuthRequest): number | null {
  return req.user?.id ?? null;
}

function parseResourceBody(resource: Resource, body: unknown, partial = false): Record<string, unknown> {
  const schema = financialSchemas[resource as FinancialResource];
  const validator = partial ? (resource === 'cards' ? cardPatch : schema.partial()) : schema;
  const result = validator.safeParse(body);
  if (!result.success) {
    throw result.error;
  }
  if (!partial) return result.data;
  // A default from a create schema must never overwrite an omitted PATCH field.
  return Object.fromEntries(Object.entries(result.data).filter(([key]) => Object.hasOwn(body as object, key)));
}

async function readCards(userId: number, id?: number) {
  const { rows } = await db.query<QueryResultRow>(
    `SELECT c.id, c.user_id, c.name, c.created_at, c.credit_limit,
            (SELECT p.amount FROM personal_items p WHERE p.user_id=c.user_id AND p.kind='limit'
              AND p.details->>'card'=c.name AND (now() AT TIME ZONE 'America/Sao_Paulo')::date
              BETWEEN p.start_date AND (p.details->>'end')::date ORDER BY start_date DESC,id LIMIT 1) AS temporary_limit, c.closing_day, c.due_day,
            COALESCE(SUM(t.amount), 0) AS used_limit,
            c.credit_limit - COALESCE(SUM(t.amount), 0) AS available_limit
     FROM cards c
     LEFT JOIN transactions t ON NOT t.recurrence_hidden AND t.user_id = c.user_id AND t.card = c.name
       AND t.type = 'expense' AND t.is_paid IS NOT TRUE
       AND (t.is_fixed IS NOT TRUE OR t.date <= (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date)
     WHERE c.user_id = $1 AND ($2::int IS NULL OR c.id = $2)
     GROUP BY c.id ORDER BY c.id DESC`,
    [userId, id ?? null],
  );
  return rows.map(row => ({
    ...row,
    credit_limit: Number(row.credit_limit),
    used_limit: Number(row.used_limit),
    available_limit: row.temporary_limit==null?Number(row.available_limit):Number(row.temporary_limit)-Number(row.used_limit),
  }));
}

export class FinancialController {
  async list(resource: Resource, req: AuthRequest, res: Response): Promise<Response> {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ error: 'Usuário não autenticado.' });

    if (resource === 'accounts') return res.status(200).json(await readAccounts(userId));
    if (resource === 'cards') return res.status(200).json(await readCards(userId));
    if (resource === 'categories' && req.query.options === '1') {
      // Older transactions store a category name without a corresponding settings row.
      const { rows } = await db.query(
        `WITH used AS (
           SELECT lower(trim(category)) AS name,
             CASE WHEN count(DISTINCT type) > 1 THEN 'both' ELSE min(type::text) END AS type
           FROM transactions
           WHERE user_id = $1 AND NOT recurrence_hidden AND trim(category) <> ''
           GROUP BY lower(trim(category))
         ), registered AS (
           SELECT DISTINCT ON (lower(trim(name))) trim(name) AS name, type::text AS type
           FROM categories WHERE user_id = $1 ORDER BY lower(trim(name)), id DESC
         )
         SELECT name, type, false AS historical FROM registered
         UNION ALL
         SELECT name, type, true AS historical FROM used u
         WHERE NOT EXISTS (SELECT 1 FROM registered c WHERE lower(c.name) = u.name)
         ORDER BY name`, [userId],
      );
      return res.status(200).json(rows);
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
    if (resource === 'goals') {
      const goal = await createGoal(userId, financialSchemas.goals.parse(req.body));
      return res.status(201).json(goal);
    }
    const config = resourceConfig[resource];
    const body = parseResourceBody(resource, req.body);
    if (resource === 'budgets') body.rollover ??= false;
    if (resource === 'accounts') body.initial_balance ??= 0;
    const values = config.columns.map((column) => body[column] ?? null);
    const placeholders = config.columns.map((_, index) => `$${index + 2}`).join(', ');
    const { rows: insertedRows } = await db.query<{ id: number }>(
      `INSERT INTO ${config.table} (user_id, ${config.columns.join(', ')}) VALUES ($1, ${placeholders}) RETURNING id`,
      [userId, ...values],
    );
    const inserted = insertedRows[0];
    if (!inserted) throw new Error('O banco não retornou o ID do registro criado.');

    if (resource === 'accounts') return res.status(201).json((await readAccounts(userId, inserted.id))[0]);
    if (resource === 'cards') return res.status(201).json((await readCards(userId, inserted.id))[0]);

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
    if (resource === 'goals') {
      const patch = goalPatch.parse(req.body);
      if (patch.current_amount !== undefined) return res.status(400).json({ error: 'Use aporte ou retirada para alterar o saldo.' });
      if (!Object.keys(patch).length) return res.status(400).json({ error: 'Nenhum campo para atualizar.' });
      if (!await updateGoal(userId, id, patch)) return res.status(404).json({ error: 'Meta não encontrada.' });
      return res.status(204).send();
    }
    const config = resourceConfig[resource];
    const body = parseResourceBody(resource, req.body, true);
    const assignments = config.columns.filter((column) => body[column] !== undefined);
    if (assignments.length === 0) return res.status(400).json({ error: 'Nenhum campo para atualizar.' });
    if (resource === 'cards') {
      // The card and its transactions must switch names in the same statement.
      const { rows } = await db.query(
        `WITH previous AS (
           SELECT id, name FROM cards WHERE id = $1 AND user_id = $2 FOR UPDATE
         ), changed AS (
           UPDATE cards c SET name = COALESCE($3, c.name), credit_limit = COALESCE($4, c.credit_limit),
             closing_day = CASE WHEN $5::boolean THEN $6::smallint ELSE c.closing_day END,
             due_day = CASE WHEN $5::boolean THEN $7::smallint ELSE c.due_day END
           FROM previous p WHERE c.id = p.id
           RETURNING c.id, c.name, p.name AS old_name
         ), renamed_schedules AS (
           UPDATE recurrences r SET card = c.name FROM changed c
           WHERE r.user_id=$2 AND r.card=c.old_name AND c.name<>c.old_name
         ), renamed AS (
           UPDATE transactions t SET card = c.name FROM changed c
           WHERE t.user_id = $2 AND t.card = c.old_name AND c.name <> c.old_name
         )
         SELECT id FROM changed`,
        [id, userId, body.name ?? null, body.credit_limit ?? null,
          body.closing_day !== undefined, body.closing_day ?? null, body.due_day ?? null],
      );
      if (!rows.length) return res.status(404).json({ error: 'Cartão não encontrado.' });
      return res.status(200).json((await readCards(userId, id))[0]);
    }
    const values = assignments.map((column) => body[column]) as (string | number | boolean | null)[];
    const assignmentSql = assignments.map((column, index) => `${column} = $${index + 1}`).join(', ');
    const result = await db.query(
      `UPDATE ${config.table} SET ${assignmentSql} WHERE id = $${values.length + 1} AND user_id = $${values.length + 2}`,
      [...values, id, userId],
    );
    if ((result.rowCount ?? 0) === 0) return res.status(404).json({ error: 'Registro não encontrado.' });
    return res.status(204).send();
  }

  async remove(resource: Resource, req: AuthRequest, res: Response): Promise<Response> {
    const userId = getUserId(req);
    const id = Number(req.params.id);
    if (!userId) return res.status(401).json({ error: 'Usuário não autenticado.' });
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID inválido.' });
    if (resource === 'accounts') {
      const removed = await removeAccount(userId, id);
      if (removed === undefined) return res.status(404).json({ error: 'Conta não encontrada.' });
      if (!removed) return res.status(409).json({ error: 'Desvincule as metas, recorrências, lançamentos ou transferências antes de excluir esta conta.' });
      return res.status(204).send();
    }
    const { table } = resourceConfig[resource];
    const result = await db.query(
      `DELETE FROM ${table} WHERE id = $1 AND user_id = $2`,
      [id, userId],
    );
    if ((result.rowCount ?? 0) === 0) return res.status(404).json({ error: 'Registro não encontrado.' });
    return res.status(204).send();
  }

  async goalHistory(req: AuthRequest, res: Response): Promise<Response> {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ error: 'Usuário não autenticado.' });
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'Meta inválida.' });
    const history = await readGoalHistory(userId, id);
    return history ? res.status(200).json(history) : res.status(404).json({ error: 'Meta não encontrada.' });
  }

  async contributeToGoal(req: AuthRequest, res: Response): Promise<Response> {
    return this.recordMovement(req, res, 'contribution');
  }

  async withdrawFromGoal(req: AuthRequest, res: Response): Promise<Response> {
    return this.recordMovement(req, res, 'withdrawal');
  }

  private async recordMovement(req: AuthRequest, res: Response, kind: MovementKind): Promise<Response> {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ error: 'Usuário não autenticado.' });
    const id = Number(req.params.id);
    const input = goalMovementSchema.safeParse(req.body);
    if (!Number.isSafeInteger(id) || id < 1 || !input.success) {
      return res.status(400).json({ error: 'Informe uma meta, um valor positivo com até duas casas decimais e, se desejar, uma nota de até 160 caracteres.' });
    }
    const changed = await moveGoalFunds(userId, id, kind, input.data.amount, input.data.note);
    if (!changed) {
      const goal = await db.query('SELECT id FROM goals WHERE id = $1 AND user_id = $2', [id, userId]);
      if (!goal.rows.length) return res.status(404).json({ error: 'Meta não encontrada.' });
      return res.status(400).json({ error: kind === 'withdrawal'
        ? 'Saldo insuficiente na meta.' : 'O aporte ultrapassa o valor máximo permitido.' });
    }
    return res.status(200).json({ ...changed, current_amount: Number(changed.current_amount) });
  }

  async report(req: AuthRequest, res: Response): Promise<Response> {
    const userId = getUserId(req);
    const month = Number(req.query.month);
    const year = Number(req.query.year);
    if (!userId) return res.status(401).json({ error: 'Usuário não autenticado.' });
    if (!Number.isInteger(year) || year < 1 || year > 9999) {
      return res.status(400).json({ error: 'Informe um ano válido.' });
    }
    if (req.query.month === undefined) {
      const { rows: monthlyRows } = await db.query<QueryResultRow>(
        `WITH periods AS MATERIALIZED (
           SELECT month, ${budgetSpan('month', '$2')} AS span FROM generate_series(1, 12) AS month
         )
         SELECT month, SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END) AS income,
          SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END) AS expense
         FROM periods JOIN transactions t ON NOT recurrence_hidden AND (${budgetDate}) <@ span
         WHERE user_id = $1 GROUP BY month ORDER BY month`,
        [userId, year],
      );
      return res.status(200).json({ monthly: monthlyRows });
    }
    if (!Number.isInteger(month) || month < 1 || month > 12) {
      return res.status(400).json({ error: 'Informe um mês válido.' });
    }
    const { rows: categoryRows } = await db.query<QueryResultRow>(
      `SELECT part.category, type, SUM(part.amount) AS total
       FROM transactions t CROSS JOIN LATERAL jsonb_to_recordset(COALESCE(t.allocation,jsonb_build_array(jsonb_build_object('category',t.category,'amount',t.amount)))) part(category text,amount numeric)
       WHERE NOT recurrence_hidden AND user_id = $1 AND ${inBudgetPeriod}
       GROUP BY part.category, type ORDER BY total DESC`,
      [userId, month, year],
    );
    const { rows: dailyRows } = await db.query<QueryResultRow>(
      `SELECT to_char(date, 'YYYY-MM-DD') AS date, type, SUM(amount) AS total
       FROM transactions t
       WHERE NOT recurrence_hidden AND user_id = $1 AND ${inBudgetPeriod}
       GROUP BY date, type ORDER BY date`,
      [userId, month, year],
    );
    // Bills use the due month independently of the user's budget period.
    const { rows: cardRows } = await db.query<QueryResultRow>(
      `SELECT
         card,
         SUM(amount) AS total,
         SUM(CASE WHEN is_paid IS TRUE THEN amount ELSE 0 END) AS paid_total,
         SUM(CASE WHEN is_paid IS NOT TRUE THEN amount ELSE 0 END) AS unpaid_total
       FROM transactions t LEFT JOIN cards c ON c.user_id = t.user_id AND c.name = t.card
       WHERE NOT t.recurrence_hidden AND t.user_id = $1 AND t.type = 'expense'
         AND card_invoice_month(t.date, t.billing_day, c.closing_day, c.due_day) = make_date($3, $2, 1)
         AND NULLIF(TRIM(card), '') IS NOT NULL
       GROUP BY card
       ORDER BY total DESC`,
      [userId, month, year],
    );
    return res.status(200).json({ byCategory: categoryRows, byCard: cardRows, daily: dailyRows });
  }

  async cardBill(req: AuthRequest, res: Response): Promise<Response> {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ error: 'Usuário não autenticado.' });
    const cardId = Number(req.params.id);
    const month = Number(req.query.month);
    const year = Number(req.query.year);
    if (!Number.isInteger(cardId) || cardId < 1 || cardId > 2147483647 ||
        !Number.isInteger(month) || month < 1 || month > 12 ||
        !Number.isInteger(year) || year < 1 || year > 9999) {
      return res.status(400).json({ error: 'Cartão ou período inválido.' });
    }
    const { rows } = await db.query(
      `SELECT t.id, t.description, t.date::text AS date, t.amount, t.is_paid
       FROM cards c LEFT JOIN transactions t ON NOT t.recurrence_hidden AND t.user_id = c.user_id AND t.card = c.name
         AND t.type = 'expense'
         AND card_invoice_month(t.date, t.billing_day, c.closing_day, c.due_day) = make_date($4, $3, 1)
       WHERE c.id = $1 AND c.user_id = $2 ORDER BY t.date, t.id`,
      [cardId, userId, month, year],
    );
    if (!rows.length) return res.status(404).json({ error: 'Cartão não encontrado.' });
    return res.status(200).json(rows.filter(row => row.id != null).map(row => ({
      ...row, amount: Number(row.amount), is_paid: Boolean(row.is_paid),
    })));
  }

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
    if (!Number.isInteger(year) || year < 1 || year > 9999) {
      return res.status(400).json({ error: 'Informe um ano válido.' });
    }

    const accountId = req.body?.account_id ?? null;
    if (accountId !== null && (!Number.isInteger(accountId) || accountId < 1 || accountId > 2147483647)) {
      return res.status(400).json({ error: 'Conta de pagamento inválida.' });
    }

    // Count exactly the rows changed by this request, even under concurrent payments.
    const { rows } = await db.query(
      `WITH selected AS (
         SELECT name, closing_day, due_day FROM cards WHERE id = $1 AND user_id = $2
            AND ($5::int IS NULL OR EXISTS (SELECT 1 FROM accounts WHERE id = $5 AND user_id = $2))
         FOR UPDATE
       ), paid AS (
         UPDATE transactions t SET is_paid = TRUE, account_id = COALESCE($5::int, t.account_id)
         FROM selected c
         WHERE NOT t.recurrence_hidden AND t.user_id = $2 AND t.card = c.name AND t.type = 'expense'
           AND card_invoice_month(t.date, t.billing_day, c.closing_day, c.due_day) = make_date($4, $3, 1)
           AND is_paid IS NOT TRUE
         RETURNING amount
       )
       SELECT name, (SELECT COUNT(*) FROM paid) AS updated,
              (SELECT COALESCE(SUM(amount), 0) FROM paid) AS total FROM selected`,
      [cardId, userId, month, year, accountId],
    );
    const bill = rows[0];
    if (!bill) return res.status(404).json({ error: 'Cartão ou conta de pagamento não encontrado.' });
    const updated = Number(bill.updated);
    return res.status(200).json({
      message: updated ? 'Fatura paga com sucesso!' : 'Nenhuma despesa pendente nesta fatura.',
      updated,
      totalAmount: Number(bill.total),
    });
  }
}
