import type { Response } from 'express';
import type { AuthRequest } from '../middleware/auth.middleware';
import { budgetOverview, copyBudget, transferBudget } from '../controllers/budgetController';
import { commitImport, reviewRows, undoImport, editBatch } from '../repositories/ImportRepository';
import { financialBackup, readTools } from '../repositories/DataToolsRepository';
import { readAdvancedReport } from '../repositories/ReportRepository';
import { advancedReport } from '../controllers/advancedReportController';
import { readTimeline } from '../repositories/TimelineRepository';
import { timeline } from '../controllers/timelineController';
import { readBudget } from '../repositories/BudgetRepository';
import { extendSchedules, setPaused } from '../repositories/RecurrenceRepository';
import { listRecurrences } from '../controllers/recurrenceController';
import { readAccounts, readTransfers } from '../repositories/AccountRepository';
import { deleteTransfer, listTransfers, writeTransfer } from '../controllers/transferController';
import { FinancialController } from '../controllers/financialController';
import { TransactionController } from '../controllers/TransactionController';
import { AuthController } from '../controllers/authController';
import { applyMigrations } from '../scripts/applyMigrations';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TransactionRepository } from '../repositories/TransactionRepository';
import { UserRepository } from '../repositories/UserRepository';
import { UserService } from './UserService';
import { TransactionService } from './TransactionService';

const db = new PGlite();
vi.mock('../config/env', () => ({ env: { jwtSecret: 'test' } }));
vi.mock('../config/db', () => ({
  default: {
    query: (sql: string, params: unknown[]) => db.query(sql, params),
    connect: async () => ({
      query: (sql: string, params: unknown[]) => db.query(sql, params),
      release: () => {},
    }),
  },
}));

const service = new TransactionService(new TransactionRepository());
const purchase = {
  description: 'Notebook',
  type: 'expense' as const,
  category: 'compras',
  amount: 100,
  installments: 3,
  date: '2026-01-15',
};

beforeAll(async () => {
  const applied = await applyMigrations(db);
  expect(applied).toContain('008_account_transfers.sql');
  expect(applied).toContain('009_financial_cycle.sql');
  expect(applied).toContain('010_card_billing_cycles.sql');
  expect(applied).toContain('011_last_weekday_cycle.sql');
  expect(applied).toContain('012_recurrences.sql');
  expect(applied).toContain('013_category_budgets.sql');
  expect(applied).toContain('014_goal_movements.sql');
  expect(applied).toContain('015_data_tools.sql');
  expect(await applyMigrations(db)).toEqual([]);
  await db.exec("INSERT INTO users (email, password_hash) VALUES ('a@example.com', 'a'), ('b@example.com', 'b')");
}, 30000);

beforeEach(async () => {
  await db.exec('TRUNCATE recurrences, transactions RESTART IDENTITY');
  await service.createTransaction(1, purchase);
});

afterAll(async () => { await db.close(); });

async function amounts() {
  const { rows } = await db.query<{ amount: string }>('SELECT amount FROM transactions ORDER BY id');
  return rows.map(row => Number(row.amount));
}

describe('transaction series in PostgreSQL', () => {
  it('keeps the original cents when editing other fields', async () => {
    await service.updateTransaction(1, 1, { ...purchase, amount: 33.34, category: 'estudo', is_paid: true }, true);
    expect(await amounts()).toEqual([33.34, 33.33, 33.33]);
    const result = await db.query('SELECT category, is_paid FROM transactions ORDER BY id');
    expect(result.rows).toEqual([true, false, false].map(is_paid => ({ category: 'estudo', is_paid })));
  });

  it('applies a new installment price only from the selected row onwards', async () => {
    await service.createTransaction(1, purchase);
    await service.updateTransaction(2, 1, { ...purchase, amount: 20.29, date: '2026-02-15' }, true);
    expect(await amounts()).toEqual([33.34, 20.29, 20.29, 33.34, 33.33, 33.33]);
  });

  it('updates the billing reference only when installment dates are moved', async () => {
    const days = async () => (await db.query<{ billing_day: number | null }>(
      'SELECT billing_day FROM transactions ORDER BY id',
    )).rows.map(row => row.billing_day);
    expect(await days()).toEqual([15, 15, 15]);
    await service.updateTransaction(2, 1, { ...purchase, date: '2026-02-20', amount: 33.33 }, true);
    expect(await days()).toEqual([15, 20, 20]);
    await service.updateTransaction(2, 1, { ...purchase, date: '2026-02-20', amount: 33.33 });
    expect(await days()).toEqual([15, 20, 20]);
    await service.updateTransaction(2, 1, { ...purchase, date: '2026-02-13', amount: 33.33 });
    expect(await days()).toEqual([15, null, 20]);
  });

  it('deletes the entire group, preserving identical purchases and other users', async () => {
    await service.createTransaction(1, purchase);
    await service.createTransaction(2, purchase);
    await db.exec('UPDATE transactions SET installment_group_id = (SELECT installment_group_id FROM transactions WHERE id = 1) WHERE user_id = 2');
    await service.deleteTransaction(2, 1, true);
    const { rows } = await db.query<{ id: number }>('SELECT id FROM transactions ORDER BY id');
    expect(rows.map(row => row.id))
      .toEqual([4, 5, 6, 7, 8, 9]);
  });

  it('blocks ambiguous bulk operations but allows individual edits and deletions', async () => {
    await db.exec('UPDATE transactions SET installment_group_id = NULL');
    await expect(service.deleteTransaction(1, 1, true)).rejects.toThrow('sem identificador');
    await expect(service.updateTransaction(1, 1, purchase, true)).rejects.toThrow('sem identificador');
    expect(await amounts()).toEqual([33.34, 33.33, 33.33]);
    await service.updateTransaction(1, 1, { ...purchase, amount: 0.01 });
    await service.deleteTransaction(2, 1);
    expect(await amounts()).toEqual([0.01, 33.33]);
  });

  it('deletes only the selected and future months of the same fixed income', async () => {
    const income = { ...purchase, type: 'income' as const, is_fixed: true, installments: 1 };
    await service.createTransaction(1, income);
    await service.createTransaction(1, income);
    await service.deleteTransaction(5, 1, true);
    const { rows } = await db.query<{ id: number }>("SELECT id FROM transactions WHERE type = 'income' ORDER BY id");
    expect(rows).toHaveLength(13);
    expect(rows[0]?.id).toBe(4);
    expect(rows[1]?.id).toBe(16);
  });
});

describe('balances, cards and goals in PostgreSQL', () => {
  const controller = new FinancialController();
  const expense = { ...purchase, date: '2020-02-29', amount: 0.1, installments: 1 };
  const income = { ...expense, type: 'income' as const, amount: 0.3 };

  beforeEach(async () => {
    await db.exec('TRUNCATE recurrences, transactions, budgets, goal_movements, goals, cards RESTART IDENTITY');
  });

  function request(body: object, userId = 1) {
    return { user: { id: userId }, params: { id: '1' }, body, query: body } as unknown as AuthRequest;
  }

  function response() {
    const status = vi.fn().mockReturnThis();
    const json = vi.fn().mockReturnThis();
    return { status, json, res: { status, json, send: vi.fn() } as unknown as Response };
  }

  it('starts with empty personal lists and only reuses the owner’s categories and cards', async () => {
    const { id } = await new UserService(new UserRepository()).registerUser('Pessoa', 'new@example.com', 'test-password');
    expect(id).toBeDefined();
    const list = async (resource: 'cards' | 'categories', options?: string) => {
      const result = response();
      await controller.list(resource, request({ options }, id!), result.res);
      return result.json.mock.calls[0]![0];
    };
    await controller.create('cards', request({ name: 'Privado' }), response().res);
    await service.createTransaction(1, expense);
    expect(await list('cards')).toEqual([]);
    expect(await list('categories')).toEqual([]);
    expect(await list('categories', '1')).toEqual([]);
    const row = { description: 'Mercado Central', type: 'expense' as const, amount: 25, date: '2020-01-01',
      account_id: null, card: null, is_paid: true, reference: null };
    expect((await reviewRows(id!, [row]))[0]).toMatchObject({ category: '', source: 'fallback' });
    await expect(commitImport(id!, '109bc235-f20a-4aed-83f1-5bdd67b6a958', 'file.csv', [row])).rejects.toThrow('categoria');
    await controller.create('cards', request({ name: 'Meu cartão' }, id!), response().res);
    await controller.create('categories', request({ name: 'Alimentação', type: 'expense' }, id!), response().res);
    expect(await list('cards')).toMatchObject([{ name: 'Meu cartão' }]);
    expect((await reviewRows(id!, [row]))[0]).toMatchObject({ category: 'alimentação', source: 'automatic' });
    expect((await reviewRows(1, [row]))[0]).toMatchObject({ category: '', source: 'fallback' });
    await service.createTransaction(id!, { ...expense, category: 'alimentação' });
    await service.createTransaction(id!, { ...income, category: 'freela' });
    expect(await list('categories', '1')).toEqual([
      { name: 'Alimentação', type: 'expense', historical: false },
      { name: 'freela', type: 'income', historical: true },
    ]);
    expect(await list('categories')).toMatchObject([{ name: 'Alimentação' }]);
  });

  it('calendar includes bill items from prior months without duplicating transactions or exposing foreign cards', async () => {
    await db.exec(`INSERT INTO cards (user_id, name, closing_day, due_day) VALUES
        (2,'Azul',1,2), (1,'Azul',25,5), (1,'Verde',15,31);
      INSERT INTO transactions (user_id,description,amount,type,category,date,card,is_fixed,is_paid) VALUES
        (1,'Compra',5,'expense','casa','2027-12-26','Azul',false,false),
        (1,'Streaming',7,'expense','casa','2028-01-25','Azul',true,true),
        (1,'Mercado',8,'expense','casa','2028-02-15','Verde',false,false),
        (1,'Salário',9,'income','trabalho','2028-02-29',NULL,true,true),
        (2,'Outra',9,'income','trabalho','2028-02-01',NULL,false,true),
        (1,'Depois',9,'income','trabalho','2028-03-01',NULL,false,true)`);
    const result = await readTimeline(1, { month: 2, year: 2028 });
    expect(result.until).toBe('2028-03-01');
    expect(result.entries).toMatchObject([
      { description: 'Compra', date: '2027-12-26', due: '2028-02-05', amount: 5 },
      { description: 'Streaming', due: '2028-02-05', paid: true, recurring: true },
      { description: 'Mercado', due: '2028-02-29', paid: false },
      { description: 'Salário', due: null, type: 'income' },
    ]);
    const invalid = response();
    await timeline(request({ month: '13', year: '2028' }), invalid.res);
    expect(invalid.status).toHaveBeenCalledWith(400);
  });

  it('forecast separates opening balance from commitments and skips hidden and out-of-range entries', async () => {
    await db.exec(`INSERT INTO accounts (user_id,name,type,initial_balance) VALUES (1,'Base','checking',0.30);
      WITH base AS (SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date AS d)
      INSERT INTO transactions (user_id,description,amount,type,category,date,is_paid,recurrence_hidden)
      SELECT 1,'Recebida',0.2,'income','casa',d,true,false FROM base;
      INSERT INTO transactions (user_id,description,amount,type,category,date,is_paid,recurrence_hidden) VALUES
        (1,'Paga',0.1,'expense','casa','2020-01-02',true,false),
        (1,'Atrasada',12,'expense','casa','2020-01-01',false,false),
        (1,'Pausada',5,'expense','casa','2020-01-01',false,true),
        (1,'Entrada',10,'income','casa',(CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date+1,true,false),
        (1,'Limite',10,'income','casa',((CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date+interval '12 months')::date,true,false),
        (2,'Outra',7,'expense','casa','2020-01-01',false,false)`);
    const result = await readTimeline(1);
    expect(result.currentBalance).toBe(0.4);
    expect(result.entries).toMatchObject([{description:'Atrasada'}, {description:'Entrada'}]);
    await db.exec("DELETE FROM accounts WHERE user_id=1 AND name='Base'");
  });

  it('budgets use the custom cycle, paid and pending expenses, and positive carry from previous periods', async () => {
    await db.exec(`UPDATE users SET cycle_day = 25 WHERE id = 1;
      INSERT INTO budgets (user_id,category,month,year,amount,rollover) VALUES
        (1,'lazer',11,2025,100.01,false),(1,'lazer',12,2025,90,true),(1,'lazer',1,2026,80,true),
        (1,'moradia',12,2025,10,false),(1,'moradia',1,2026,35,true),(2,'lazer',1,2026,10,true);
      INSERT INTO transactions (user_id,description,category,type,amount,date,is_paid,recurrence_hidden) VALUES
        (1,'Cinema','lazer','expense',70,'2025-11-24',true,false),
        (1,'Shows','lazer','expense',60,'2025-12-24',false,false),
        (1,'Condo','moradia','expense',25,'2025-12-20',false,false),
        (1,'Games','Lazer','expense',40,'2025-12-25',true,false),
        (1,'Food','lazer','expense',20,'2026-01-24',false,false),
        (1,'Bus','transporte','expense',8.01,'2026-01-23',false,false),
        (1,'Next','lazer','expense',600,'2026-01-25',false,false),
        (1,'Paused','lazer','expense',300,'2026-01-10',false,true),
        (1,'Work','lazer','income',900,'2026-01-01',true,false),
        (2,'Other','lazer','expense',500,'2026-01-01',true,false)`);
    try {
      const result = response();
      await budgetOverview(request({ month: '1', year: '2026' }),result.res);
      expect(result.json.mock.calls[0]![0]).toMatchObject({
        budgets: [
          { category: 'lazer', amount: 80, spent_amount: 60, carried_amount: 60.01, remaining_amount: 80.01 },
          { category: 'moradia', amount: 35, spent_amount: 0, carried_amount: 0, remaining_amount: 35 },
        ],
        unplanned: [{ category: 'transporte', spent_amount: 8.01 }],
        history_months: 2, suggestions: { lazer: 65, moradia: 12.5 },
      });
      await db.exec("UPDATE budgets SET rollover=false WHERE user_id=1 AND month=12");
      expect((await readBudget(1,{month:1,year:2026})).budgets[0]?.carried_amount).toBe(30);
    } finally {
      await db.exec('UPDATE users SET cycle_day=1 WHERE id=1');
    }
  });

  it('copies only missing limits across years, with no duplication or inherited balances in the base', async () => {
    await db.exec(`INSERT INTO budgets(user_id,category,month,year,amount,rollover) VALUES
      (1,'Food',12,2026,80,true),(1,'bus',12,2026,65,false),
      (1,'bus',1,2027,12,false),(2,'games',12,2026,99,true)`);
    const period = { month: 1, year: 2027 };
    for (const copied of [1,0]) {
      const result = response();
      await copyBudget(request(period),result.res);
      expect(result.json).toHaveBeenCalledWith({ copied });
    }
    expect((await readBudget(1,period)).budgets).toMatchObject([
      { category: 'bus', amount: 12, carried_amount: 0 },
      { category: 'food', amount: 80, carried_amount: 80 },
    ]);
  });

  it('moves only available budget within one user and month and preserves the total to the cent', async () => {
    await db.exec(`INSERT INTO budgets(user_id,category,month,year,amount) VALUES
      (1,'a',1,2026,50.01),(1,'b',1,2026,10),(2,'c',1,2026,300),(1,'d',2,2026,60);
      INSERT INTO transactions(user_id,description,category,type,amount,date)
      VALUES(1,'Test','a','expense',30,'2026-01-04')`);
    const input = { source_id: 1, destination_id: 2, amount: 20.01, month: 1, year: 2026 };
    for (const [changes, code] of [[{amount:0},400],[{amount:0.001},400],[{destination_id:1},400],
      [{destination_id:3},404],[{destination_id:4},404],[{amount:20.02},409],[{},204],[{amount:0.01},409]] as const) {
      const r = response();
      await transferBudget(request({ ...input, ...changes }), r.res);
      expect(r.status).toHaveBeenCalledWith(code);
    }
    expect((await readBudget(1,input)).budgets).toMatchObject([
      { amount: 30, remaining_amount: 0 },{ amount: 30.01, remaining_amount: 30.01 },
    ]);
    expect((await service.getTransactionSummary(1,1,2026)).totalExpense).toBe(30);
  });

  it('supports inclusive end dates for weekly, fortnightly, monthly and annual charges', async () => {
    for (const [frequency, start, end, expected] of [
      ['weekly', '2026-12-24','2027-01-07',['2026-12-24','2026-12-31','2027-01-07']],
      ['biweekly','2026-12-24','2027-01-21',['2026-12-24','2027-01-07','2027-01-21']],
      ['monthly','2024-01-31','2024-03-31',['2024-01-31','2024-02-29','2024-03-31']],
      ['yearly','2024-02-29','2028-02-29',['2024-02-29','2025-02-28','2026-02-28','2027-02-28','2028-02-29']],
    ] as const) {
      const first = await service.createTransaction(1, { ...expense, is_fixed: true, frequency, date: start, recurrence_end_date: end });
      await extendSchedules(1, 2029);
      const result = await db.query<{date:string}>('SELECT date::text FROM transactions WHERE installment_group_id=$1 ORDER BY date', [first.installment_group_id]);
      expect(result.rows.map(row => row.date)).toEqual(expected);
    }
  });

  it('extends open schedules once, keeps exceptions, pauses and resumes without duplicate charges', async () => {
    const first = await service.createTransaction(1, { ...expense, date: '2090-01-01', frequency: 'weekly', is_fixed: true, subscription: true });
    const id = first.installment_group_id!;
    const before = await db.query('SELECT id FROM transactions ORDER BY id');
    expect(before.rows.length).toBeGreaterThan(52);
    await service.deleteTransaction(2, 1);
    await service.updateTransaction(3, 1, { ...expense, amount: 41, date: '2090-01-15' });
    await service.togglePaymentStatus(4, 1, true);
    expect(await setPaused(2, id, true)).toBe(false);
    expect(await setPaused(1, id, true)).toBe(true);
    await extendSchedules(1, 2094);
    expect((await service.getTransactionsByUserId(1, {page:1,pageSize:10})).total).toBe(1);
    expect(await setPaused(1, id, false)).toBe(true);
    await service.updateTransaction(5, 1, { ...expense, amount: 50, date:'2090-01-30' }, true);
    await Promise.all([extendSchedules(1, 2094), extendSchedules(1, 2094)]);
    const extended = await db.query<{ n: number; amount: string }>('SELECT installment_number AS n,amount FROM transactions ORDER BY installment_number');
    expect(extended.rows.length).toBeGreaterThan(250);
    expect(new Set(extended.rows.map(r => r.n)).size).toBe(extended.rows.length);
    expect(extended.rows[1]).toEqual({ n: 3, amount: '41.00' });
    expect(extended.rows.at(-1)?.amount).toBe('50.00');
    await service.deleteTransaction(5,1,true);
    await extendSchedules(1, 2096);
    expect((await service.getTransactionsByUserId(1, {page:1,pageSize:10})).total).toBe(3);
  });

  it('keeps a paused subscription out of payment and reports, including on resume after a missed date', async () => {
    await controller.create('cards', request({ name: 'Inter' }), response().res);
    const first = await service.createTransaction(1, { ...expense, card: 'Inter', amount: 15, is_fixed:true,
      date: '2091-10-02', frequency: 'monthly', recurrence_end_date: '2091-12-31' });
    const id = first.installment_group_id!;
    await setPaused(1, id, true);
    const period = request({ month: 10, year: 2091 });
    const paid = response();
    await controller.payCardBill(period, paid.res);
    expect(paid.json.mock.calls[0]![0].updated).toBe(0);
    const report = response();
    await controller.report(period, report.res);
    expect(report.json.mock.calls[0]![0]).toMatchObject({ byCard: [], daily: [], byCategory: [] });
    expect((await service.getTransactionSummary(1,10,2091)).totalExpense).toBe(0);
    // Simulate the first due date passing while the schedule was paused.
    await db.exec("UPDATE transactions SET date='2020-01-01' WHERE id=1");
    await setPaused(1, id, false);
    const list = await service.getTransactionsByUserId(1,{page:1,pageSize:10});
    expect(list.total).toBe(2);
    expect(list.rows.every(entry => !entry.is_paid)).toBe(true);
  });

  it('does not project beyond the inclusive end after a series date change', async () => {
    await service.createTransaction(1, { ...expense, is_fixed: true, date:'2090-02-01',
      frequency:'weekly', recurrence_end_date:'2090-02-15' });
    await service.updateTransaction(1, 1, { ...expense, date:'2090-02-02' }, true);
    const list = await service.getTransactionsByUserId(1,{page:1,pageSize:10});
    expect(list.total).toBe(2);
    await expect(service.updateTransaction(1, 1, { ...expense, date:'2090-02-16' }, true)).rejects.toThrow('encerramento');
  });

  it('lists only the signed-in user’s reminders, upcoming items and repeated charges', async () => {
    const current = await db.query<{ day:string }>("SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date::text AS day");
    const date = current.rows[0]!.day;
    for (const owner of [1,2]) {
      await service.createTransaction(owner, { ...expense, date, frequency:'monthly', is_fixed:true,
        subscription:true, reminder_days:3, description:'Música' });
    }
    await db.exec(`INSERT INTO transactions (user_id,description,amount,type,category,date)
      SELECT 1,'Filmes',19.90,'expense','lazer',(CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date-d
      FROM (VALUES (30),(0)) AS offsets(d)`);
    const overview = response();
    await listRecurrences(request({}),overview.res);
    expect(overview.json.mock.calls[0]![0]).toMatchObject({
      reminders:[{ description:'Música', days_left:0 }], suggestions:[{ label:'filmes',amount:19.9 }],
      schedules:[{ subscription:true, upcoming:{ date } }],
    });
    await service.togglePaymentStatus(1,1,true);
    const paid = response();
    await listRecurrences(request({}),paid.res);
    expect(paid.json.mock.calls[0]![0].reminders).toEqual([]);
  });

  it('repeats the full expense, keeps the due day and only pays the first charge', async () => {
    const rent = { ...expense, is_fixed: true, frequency: 'monthly' as const, recurrence_end_date: '2026-03-30', is_paid: true, date: '2026-01-30', amount: 999.99 };
    await service.createTransaction(1, rent);
    await service.createTransaction(1, { ...expense, date: '2026-02-01' });
    await service.createTransaction(2, rent);
    const rows = await db.query("SELECT date::text, amount, is_paid FROM transactions WHERE user_id=1 AND is_fixed ORDER BY id");
    expect(rows.rows).toEqual([
      { date: '2026-01-30', amount: '999.99', is_paid: true },
      { date: '2026-02-28', amount: '999.99', is_paid: false },
      { date: '2026-03-30', amount: '999.99', is_paid: false },
    ]);
    const result = response();
    await new TransactionController().list(request({ recurring: 'true', onlyFirstInstallment: 'true', month: 2, year: 2026 }), result.res);
    expect(result.json.mock.calls[0]![0].data).toMatchObject([{ id: 2, is_fixed: true }]);
  });

  it('edits and ends a recurring expense without changing earlier months, later payments or other users', async () => {
    const fixed = { ...expense, is_fixed: true, frequency: 'monthly' as const, recurrence_end_date: '2026-04-30', date: '2025-12-01' };
    await service.createTransaction(1, fixed);
    await service.createTransaction(2, fixed);
    await db.exec('UPDATE transactions SET installment_group_id = (SELECT installment_group_id FROM transactions WHERE id = 1) WHERE user_id = 2');
    await service.togglePaymentStatus(4, 1, true);
    await service.updateTransaction(2, 1, { ...expense, date: '2026-01-31', amount: 50, is_paid: true }, true);
    const result = await db.query("SELECT date::text, amount, is_paid FROM transactions WHERE user_id=1 ORDER BY id");
    expect(result.rows).toEqual([
      { date: '2025-12-01', amount: '0.10', is_paid: false },
      { date: '2026-01-31', amount: '50.00', is_paid: true },
      { date: '2026-02-28', amount: '50.00', is_paid: false },
      { date: '2026-03-01', amount: '0.10', is_paid: true },
      { date: '2026-04-30', amount: '50.00', is_paid: false },
    ]);
    await expect(service.updateTransaction(3, 1, income)).rejects.toThrow('recorrência');
    await service.deleteTransaction(3, 1, true);
    const remaining = await db.query<{ id: number }>('SELECT id FROM transactions ORDER BY id');
    expect(remaining.rows.map(r => r.id)).toEqual([1, 2, 4, 6, 7, 8, 9, 10]);
    await service.deleteTransaction(2, 1);
    expect((await db.query('SELECT id FROM transactions WHERE user_id = 1 ORDER BY id')).rows).toEqual([{ id: 1 }, { id: 4 }]);
  });

  it('preserves last weekday scheduling when changing future salary dates', async () => {
    await service.createTransaction(1, { ...income, is_fixed: true, frequency: 'monthly', recurrence_end_date: '2027-02-28', date: '2026-12-02' });
    await service.updateTransaction(1, 1, { ...income, date: '2026-12-31' }, true);
    const result = await db.query('SELECT date::text FROM transactions ORDER BY id');
    expect(result.rows).toEqual([{ date: '2026-12-31' }, { date: '2027-01-29' }, { date: '2027-02-26' }]);
  });

  it('projects monthly card charges without reserving future subscription fees', async () => {
    await controller.create('cards', request({ name: 'Inter', credit_limit: 100, closing_day: 25, due_day: 5 }), response().res);
    await service.createTransaction(1, { ...expense, card: 'Inter', amount: 10, is_fixed: true, frequency: 'monthly', recurrence_end_date: '2090-03-10', date: '2090-01-10' });
    await service.createTransaction(1, { ...expense, card: 'Inter', amount: 5, is_fixed: true, frequency: 'monthly', recurrence_end_date: '2020-02-10', date: '2020-01-10' });
    const cards = response();
    await controller.list('cards', request({}), cards.res);
    expect(cards.json.mock.calls[0]![0]).toMatchObject([{ used_limit: 10, available_limit: 90 }]);
    const bill = response();
    await controller.cardBill(request({ month: 3, year: 2090 }), bill.res);
    expect(bill.json.mock.calls[0]![0]).toMatchObject([{ amount: 10, is_paid: false }]);
  });

  it('validates the cycle preference and saves it only for the signed-in user', async () => {
    const auth = new AuthController();
    const users = new UserRepository();
    for (const day of [-1, 32, 1.5, '25', null]) {
      const invalid = response();
      await auth.updatePreferences(request({ cycle_day: day }), invalid.res);
      expect(invalid.status).toHaveBeenCalledWith(400);
    }
    try {
      const saved = response();
      await auth.updatePreferences(request({ cycle_day: 25, id: 2 }), saved.res);
      expect(saved.json.mock.calls[0]![0]).toMatchObject({ id: 1, cycle_day: 25 });
      expect(saved.json.mock.calls[0]![0]).not.toHaveProperty('password_hash');
      expect((await users.findByEmail('a@example.com'))?.cycle_day).toBe(25);
      expect((await users.findById(2))?.cycle_day).toBe(1);
      const profile = response();
      await auth.profile(request({}), profile.res);
      expect(profile.json.mock.calls[0]![0]).toMatchObject({ id: 1, cycle_day: 25 });
    } finally {
      await users.updateCycleDay(1, 1);
    }
  });

  it('keeps paid and pending installments in their calendar months while payday funds the next budget', async () => {
    const users = new UserRepository();
    try {
      await users.updateCycleDay(1, 0);
      await db.exec("INSERT INTO cards (user_id, name, closing_day, due_day) VALUES (1, 'Azul', 10, 20)");
      await service.createTransaction(1, { ...purchase, amount: 16.50, date: '2026-10-31', card: 'Azul' });
      await service.togglePaymentStatus(2, 1, true);
      await service.createTransaction(1, { ...income, category: 'salario', date: '2026-11-30', amount: 300 });
      await service.createTransaction(1, { ...expense, date: '2027-01-31', amount: 10 });
      const paid = (month: number) => service.getTransactionsByUserId(1, {
        month, year: 2026, status: 'paid', page: 1, pageSize: 20,
      });
      expect(await paid(11)).toMatchObject({ total: 1, rows: [{ installment_number: 2, is_paid: true }] });
      expect(await paid(12)).toMatchObject({ total: 0, rows: [] });
      expect(await service.getTransactionSummary(1, 11, 2026)).toMatchObject({ paidExpense: 5.5, totalIncome: 0 });
      expect(await service.getTransactionSummary(1, 12, 2026)).toMatchObject({ pendingExpense: 5.5, totalIncome: 300, paidExpense: 0 });
      expect((await service.getTransactionSummary(1, 1, 2027)).totalExpense).toBe(10);
      expect((await service.getTransactionSummary(1, 2, 2027)).totalExpense).toBe(0);
      expect((await readBudget(1, { month: 12, year: 2026 })).unplanned).toEqual([{ category: 'compras', spent_amount: 5.5 }]);
      const monthly = response();
      await controller.report(request({ month: 12, year: 2026 }), monthly.res);
      expect(monthly.json.mock.calls[0]![0].byCard).toMatchObject([{ card: 'Azul', paid_total: '5.50' }]);
      expect(monthly.json.mock.calls[0]![0].daily).toMatchObject([
        { date: '2026-11-30', type: 'income' }, { date: '2026-12-31', type: 'expense' },
      ]);
      const yearly = response();
      await controller.report(request({ year: 2026 }), yearly.res);
      expect(yearly.json.mock.calls[0]![0].monthly.map((r: Record<string, string>) =>
        [r.month, Number(r.income), Number(r.expense)])).toEqual([[10, 0, 5.5], [11, 0, 5.5], [12, 300, 5.5]]);
      const range = { start: '2026-12-01', end: '2026-12-31', compareStart: '2026-11-01', compareEnd: '2026-11-30', scope: 'all' as const };
      const report = await readAdvancedReport(1, { ...range, basis: 'budget' });
      expect(report.flows).toMatchObject([
        { period: 'comparison', type: 'expense', amount: 5.5 },
        { period: 'primary', type: 'income', amount: 300 },
        { period: 'primary', type: 'expense', amount: 5.5 },
      ]);
      const actual = await readAdvancedReport(1, range);
      expect(actual.flows).toContainEqual(expect.objectContaining({ period: 'comparison', type: 'income', date: '2026-11-30' }));
      expect(actual.changes).toEqual(report.changes);
    } finally {
      await users.updateCycleDay(1, 1);
    }
  });

  it('keeps one recurring salary per cycle when the last weekday moves before the 28th', async () => {
    const users = new UserRepository();
    try {
      const saved = response();
      await new AuthController().updatePreferences(request({ cycle_day: 0 }), saved.res);
      expect(saved.json.mock.calls[0]![0]).toMatchObject({ cycle_day: 0 });
      for (const date of ['2025-12-31', '2026-12-31']) {
        await service.createTransaction(1, { ...income, category: 'salario', date, is_fixed: true, amount: 100 });
      }
      for (const year of [2026, 2027]) {
        const annual = response();
        await controller.report(request({ year }), annual.res);
        const months = annual.json.mock.calls[0]![0].monthly;
        expect(months).toHaveLength(12);
        for (const row of months) expect(Number(row.income)).toBe(100);
        for (const month of [2, 3]) {
          const summary = await service.getTransactionSummary(1, month, year);
          expect(summary.totalIncome).toBe(100);
          const list = await service.getTransactionsByUserId(1, { month, year, page: 1, pageSize: 20 });
          expect(list.total).toBe(1);
        }
      }
      const spans = await db.query(`SELECT budget_period(1, 2, 2027)::text AS feb,
        budget_period(1, 3, 2027)::text AS mar, budget_period(1, 3, 2024)::text AS leap`);
      expect(spans.rows[0]).toEqual({ feb: '[2027-01-29,2027-02-26)', mar: '[2027-02-26,2027-03-31)',
        leap: '[2024-02-29,2024-03-29)' });
    } finally {
      await users.updateCycleDay(1, 1);
    }
  });

  it('projects, edits and ends a series with legacy enum and bigint columns', async () => {
    await db.exec('BEGIN');
    try {
      await db.exec(`
        CREATE TYPE transactions_type AS ENUM ('income', 'expense');
        ALTER TABLE transactions DROP CONSTRAINT transactions_type_check,
          ALTER COLUMN type TYPE transactions_type USING type::transactions_type,
          ALTER COLUMN id TYPE bigint,
          ALTER COLUMN user_id TYPE bigint,
          ALTER COLUMN account_id TYPE bigint,
          ALTER COLUMN installments TYPE bigint,
          ALTER COLUMN installment_number TYPE bigint;
        INSERT INTO recurrences (user_id, id, type, description, category, amount, frequency, start_date, anchor_date, end_date)
        VALUES (1, 'test-expense', 'expense', 'Rent', 'Home', 50, 'monthly', '2025-01-10', '2025-01-10', '2025-03-31'),
               (1, 'test-income', 'income', 'Salary', 'Work', 120, 'monthly', '2025-01-10', '2025-01-10', '2025-03-31');
      `);
      await extendSchedules(1, 2025);
      const list = await service.getTransactionsByUserId(1, { month: 2, year: 2025, page: 1, pageSize: 10 });
      expect(list.total).toBe(2);
      const rent = list.rows.find(t => t.type === 'expense')!;
      await service.updateTransaction(Number(rent.id), 1, { ...expense, date: '2025-02-12', amount: 65 }, true);
      const march = await service.getTransactionSummary(1, 3, 2025);
      expect(march).toMatchObject({ totalExpense: 65, totalIncome: 120 });
      await service.deleteTransaction(Number(rent.id), 1, true);
      expect(await service.getTransactionSummary(1, 3, 2025)).toMatchObject({ totalExpense: 0, totalIncome: 120 });
      expect((await service.getTransactionSummary(1, 1, 2025)).totalExpense).toBe(50);
    } finally {
      await db.exec('ROLLBACK');
    }
  });

  it('loads the dashboard when legacy user IDs are bigint and budget_period expects integer', async () => {
    await db.exec('BEGIN');
    try {
      await db.exec(`
        ALTER TABLE users ALTER COLUMN id TYPE bigint;
        ALTER TABLE accounts ALTER COLUMN user_id TYPE bigint;
        ALTER TABLE transactions ALTER COLUMN user_id TYPE bigint;
        UPDATE users SET cycle_day = 25 WHERE id = 1;
        INSERT INTO transactions (user_id, description, category, amount, type, date)
        VALUES (1, 'Salary', 'Work', 125, 'income', '2026-11-25'),
               (1, 'Next period', 'Work', 200, 'income', '2026-12-25'),
               (2, 'Other user', 'Work', 300, 'income', '2026-12-01');
      `);
      const query = request({ month: '12', year: '2026', page: '1', pageSize: '6', sort: 'recent', onlyFirstInstallment: 'true' });
      const transactions = new TransactionController();
      const list = response();
      await transactions.list(query, list.res);
      expect(list.status).toHaveBeenCalledWith(200);
      expect(list.json.mock.calls[0]![0]).toMatchObject({
        data: [{ description: 'Salary' }], pagination: { total: 1, pageSize: 6 },
      });
      const summary = response();
      await transactions.getSummary(query, summary.res);
      expect(summary.json.mock.calls[0]![0]).toMatchObject({ totalIncome: 125 });
      const report = response();
      await controller.report(query, report.res);
      expect(report.json.mock.calls[0]![0].daily).toMatchObject([{ date: '2026-11-25' }]);
      const yearly = response();
      await controller.report(request({ year: '2026' }), yearly.res);
      expect(yearly.json.mock.calls[0]![0].monthly).toMatchObject([{ month: 12 }]);
    } finally {
      await db.exec('ROLLBACK');
    }
  });

  it('groups transactions by budget cycle across years, keeping bills on calendar months', async () => {
    const users = new UserRepository();
    expect((await users.findById(1))?.cycle_day).toBe(1);
    try {
      expect(await users.updateCycleDay(1, 25)).toMatchObject({ id: 1, cycle_day: 25 });
      expect((await users.findById(2))?.cycle_day).toBe(1);
      await db.exec(`INSERT INTO transactions (user_id, description, category, amount, type, date, card) VALUES
        (1,'A','a',10,'expense','2019-12-24','Inter'),
        (1,'B','b',100,'income','2019-12-25',NULL),
        (1,'C','c',20,'expense','2020-01-24','Inter'),
        (1,'D','d',30,'expense','2020-01-25','Inter')`);
      expect(await service.getTransactionSummary(1, 1, 2020)).toMatchObject({ projectedBalance: 80 });
      const list = await service.getTransactionsByUserId(1, { month: 1, year: 2020, page: 1, pageSize: 20 });
      expect(list.rows.map(row => row.description)).toEqual(['C', 'B']);
      const monthly = response();
      await controller.report(request({ month: 1, year: 2020 }), monthly.res);
      const report = monthly.json.mock.calls[0]![0];
      expect(report.daily.map((r: { date: string }) => r.date)).toEqual(['2019-12-25', '2020-01-24']);
      expect(report.byCategory.map((r: { category: string }) => r.category)).toEqual(['b', 'c']);
      expect(Number(report.byCard[0].total)).toBe(50);
      const annual = response();
      await controller.report(request({ year: 2020 }), annual.res);
      expect(annual.json.mock.calls[0]![0].monthly.map((r: Record<string, string>) =>
        [r.month, Number(r.income), Number(r.expense)])).toEqual([[1, 100, 20], [2, 0, 30]]);
      await users.updateCycleDay(1, 31);
      const result = await db.query(`SELECT budget_period(1, 2, 2024)::text AS feb,
        budget_period(1, 3, 2024)::text AS mar, budget_period(1, 3, 2025)::text AS next_year`);
      expect(result.rows[0]).toEqual({ feb: '[2024-01-31,2024-02-29)', mar: '[2024-02-29,2024-03-31)',
        next_year: '[2025-02-28,2025-03-31)' });
    } finally {
      await users.updateCycleDay(1, 1);
    }
    expect(await service.getTransactionSummary(1, 1, 2020)).toMatchObject({ projectedBalance: -50 });
  });

  it('separates paid, pending, future and prior amounts for the selected user', async () => {
    await service.createTransaction(1, { ...income, date: '2019-12-31', amount: 10 });
    await service.createTransaction(1, income);
    await service.createTransaction(1, expense);
    await service.createTransaction(1, { ...expense, amount: 0.2, is_paid: true });
    await service.createTransaction(1, { ...income, date: '2099-01-01' });
    await service.createTransaction(1, { ...expense, date: '2099-01-02', is_paid: true });
    await service.createTransaction(2, income);
    const february = () => service.getTransactionSummary(1, 2, 2020);
    expect(await february()).toEqual({
      totalIncome: 0.3, totalExpense: 0.3, paidExpense: 0.2, pendingExpense: 0.1,
      balance: 0, projectedBalance: 0, realizedBalance: 0.1, currentBalance: 10.1, unassignedBalance: 10.1,
    });
    expect(await service.getTransactionSummary(1, 1, 2099)).toMatchObject({
      projectedBalance: 0.2, realizedBalance: 0, currentBalance: 10.1,
    });
    expect(await service.getTransactionSummary(1, 1, 2020)).toMatchObject({
      projectedBalance: 0, realizedBalance: 0, currentBalance: 10.1,
    });
    await service.togglePaymentStatus(3, 1, true);
    await service.updateTransaction(3, 1, { ...expense, category: 'livros' });
    expect(await february()).toMatchObject({ realizedBalance: 0, pendingExpense: 0, currentBalance: 10 });
    const paid = await service.getTransactionsByUserId(1, { month: 2, year: 2020, status: 'paid', page: 1, pageSize: 20 });
    expect(paid.total).toBe(2);
    expect(await service.togglePaymentStatus(3, 1)).toEqual({ id: 3, is_paid: false });
    expect(await february()).toMatchObject({ realizedBalance: 0.1, currentBalance: 10.1 });
    await expect(service.togglePaymentStatus(2, 1, false)).rejects.toThrow();
    await expect(service.getTransactionSummary(1, 13, 2020)).rejects.toThrow();
    await expect(service.getTransactionSummary(1, 2)).rejects.toThrow();
  });

  it('uses the São Paulo calendar day even in a different database time zone', async () => {
    await db.exec("SET TIME ZONE 'Pacific/Kiritimati'");
    try {
      await db.exec(`INSERT INTO transactions (user_id, description, category, amount, type, date)
        SELECT 1, 'Salário', 'renda', 1.01, 'income',
          (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date + n
        FROM generate_series(0,1) AS n`);
      expect(await service.getTransactionSummary(1)).toMatchObject({ currentBalance: 1.01, projectedBalance: 2.02 });
    } finally {
      await db.exec("SET TIME ZONE 'UTC'");
    }
  });

  it('pays only the first installment and keeps calendar dates on a series edit', async () => {
    await service.createTransaction(1, { ...purchase, date: '2024-01-31', is_paid: true });
    const dates = async () => (await db.query(
      'SELECT date::text, is_paid FROM transactions ORDER BY id'
    )).rows;
    expect(await dates()).toEqual([
      { date: '2024-01-31', is_paid: true }, { date: '2024-02-29', is_paid: false },
      { date: '2024-03-29', is_paid: false },
    ]);
    const original = await dates();
    await service.updateTransaction(2, 1, { ...purchase, date: '2024-02-29', amount: 33.33 }, true);
    expect(await dates()).toEqual(original);
    await expect(service.createTransaction(1, { ...expense, date: '2025-02-29' })).rejects.toThrow();
    await expect(service.createTransaction(1, { ...expense, date: '2020-02-29T23:00:00-03:00' })).rejects.toThrow();
  });

  it('uses all unpaid installments for limits but settles exactly one monthly bill once', async () => {
    await db.exec(`INSERT INTO cards (user_id, name, credit_limit) VALUES (1,'Inter',1.00),(2,'Inter',1.00);
      INSERT INTO transactions (user_id, description, amount, type, category, date, card)
        SELECT 1, 'Livro', 0.01, 'expense', 'estudo', '2020-02-10', 'Inter' FROM generate_series(1,101)`);
    await service.createTransaction(1, { ...expense, card: 'Inter', is_paid: true });
    await service.createTransaction(1, { ...expense, card: 'Inter', date: '2020-03-01' });
    await service.createTransaction(2, { ...expense, card: 'Inter' });
    const period = request({ month: 2, year: 2020 });
    const cards = async () => {
      const { res, json } = response();
      await controller.list('cards', period, res);
      return json.mock.calls[0]![0];
    };
    expect(await cards()).toMatchObject([{ used_limit: 1.11, available_limit: -0.11 }]);
    const report = response();
    await controller.report(period, report.res);
    expect(report.json.mock.calls[0]![0].byCard).toEqual([
      { card: 'Inter', total: '1.11', paid_total: '0.10', unpaid_total: '1.01' },
    ]);
    const pay = async () => {
      const { res, json } = response();
      await controller.payCardBill(period, res);
      return json.mock.calls[0]![0];
    };
    expect(await Promise.all([pay(), pay()])).toEqual(expect.arrayContaining([
      expect.objectContaining({ updated: 101, totalAmount: 1.01 }),
      expect.objectContaining({ updated: 0, totalAmount: 0 }),
    ]));
    expect(await cards()).toMatchObject([{ used_limit: 0.1, available_limit: 0.9 }]);
    expect(await service.getTransactionSummary(2, 2, 2020)).toMatchObject({ pendingExpense: 0.1 });
  });

  it('lists and pays exactly the bill due in January across years, users and budget cycles', async () => {
    await controller.create('cards', request({ name: 'Inter', closing_day: 25, due_day: 5, credit_limit: 100 }), response().res);
    await controller.create('cards', request({ name: 'Outro', closing_day: 5, due_day: 15 }), response().res);
    await controller.create('cards', request({ name: 'Inter', closing_day: 25, due_day: 5 }, 2), response().res);
    await db.exec("UPDATE users SET cycle_day = 20 WHERE id = 1");
    try {
      for (const [i, date] of ['2025-11-25', '2025-11-26', '2025-12-25', '2025-12-26'].entries()) {
        await service.createTransaction(1, { ...expense, date, amount: i + 1, card: 'Inter', is_paid: i === 1 });
      }
      await service.createTransaction(2, { ...expense, card: 'Inter', date: '2025-12-10' });
      await service.createTransaction(1, { ...expense, card: 'Outro', date: '2026-01-05' });
      const period = { month: 1, year: 2026 };
      const report = response();
      await controller.report(request(period), report.res);
      expect(report.json.mock.calls[0]![0].byCard).toMatchObject([
        { card: 'Inter', total: '5.00', unpaid_total: '3.00' },
        { card: 'Outro', total: '0.10' },
      ]);
      const details = response();
      await controller.cardBill(request(period), details.res);
      expect(details.json.mock.calls[0]![0]).toMatchObject([
        { date: '2025-11-26', amount: 2, is_paid: true },
        { date: '2025-12-25', amount: 3, is_paid: false },
      ]);
      const denied = response();
      await controller.cardBill(request(period, 2), denied.res);
      expect(denied.status).toHaveBeenCalledWith(404);
      const paid = response();
      await controller.payCardBill(request(period), paid.res);
      expect(paid.json.mock.calls[0]![0]).toMatchObject({ updated: 1, totalAmount: 3 });
      const renamed = response();
      await controller.update('cards', request({ name: 'Novo' }), renamed.res);
      expect(renamed.json.mock.calls[0]![0]).toMatchObject({ closing_day: 25, due_day: 5, used_limit: 5 });
      const reset = response();
      await controller.update('cards', request({ closing_day: null, due_day: null }), reset.res);
      expect(reset.json.mock.calls[0]![0]).toMatchObject({ closing_day: null, due_day: null });
      const empty = response();
      await controller.cardBill(request(period), empty.res);
      expect(empty.json.mock.calls[0]![0]).toEqual([]);
    } finally {
      await db.exec('UPDATE users SET cycle_day = 1 WHERE id = 1');
    }
  });

  it('keeps one installment per bill after a short month and deletion of the first installment', async () => {
    await controller.create('cards', request({ name: 'Teste', closing_day: 29, due_day: 31 }), response().res);
    await service.createTransaction(1, { ...purchase, card: 'Teste', date: '2025-01-30' });
    async function bill(month: number) {
      const result = response();
      await controller.cardBill(request({ month, year: 2025 }), result.res);
      return result.json.mock.calls[0]![0];
    }
    expect(await bill(1)).toEqual([]);
    expect(await bill(2)).toMatchObject([{ date: '2025-01-30' }]);
    await db.exec('DELETE FROM transactions WHERE installment_number = 1');
    expect(await bill(3)).toMatchObject([{ date: '2025-02-28' }]);
    expect(await bill(4)).toMatchObject([{ date: '2025-03-30' }]);
  });

  it('keeps the original limit and unpaid amounts when renaming a card', async () => {
    await controller.create('cards', request({ name: 'Inter', credit_limit: 1 }), response().res);
    await service.createTransaction(1, { ...expense, card: 'Inter' });
    const { res, json } = response();
    await controller.update('cards', request({ name: 'Novo' }), res);
    expect(json.mock.calls[0]![0]).toMatchObject({ name: 'Novo', credit_limit: 1, used_limit: 0.1, available_limit: 0.9 });
  });

  it('keeps an ordered ledger and reopens a completed goal after a withdrawal', async () => {
    const goal = { name: 'Casa', target_amount: 10, current_amount: 9.7, color: '#336699', icon: 'bank' };
    await controller.create('goals', request(goal), response().res);
    const history = async () => {
      const { res, json } = response();
      await controller.goalHistory(request({}), res);
      return json.mock.calls[0]![0];
    };
    const deposit = response();
    await controller.contributeToGoal(request({ amount: 0.3, note: ' Final ' }), deposit.res);
    expect(deposit.json).toHaveBeenCalledWith(expect.objectContaining({ completed_at: expect.anything(), current_amount: 10 }));
    const invalid = response();
    await controller.update('goals', request({ current_amount: 100 }), invalid.res);
    expect(invalid.status).toHaveBeenCalledWith(400);
    const withdrawals = await Promise.all([6, 6].map(async amount => {
      const { res, status } = response();
      await controller.withdrawFromGoal(request({ amount }), res);
      return status.mock.calls[0]![0];
    }));
    expect(withdrawals.sort()).toEqual([200, 400]);
    expect(await history()).toMatchObject([
      { kind: 'withdrawal', amount: 6, balance_after: 4 },
      { kind: 'contribution', amount: 0.3, balance_after: 10, note: 'Final' },
      { kind: 'opening', amount: 9.7, balance_after: 9.7 },
    ]);
    expect((await db.query('SELECT completed_at FROM goals')).rows[0]).toEqual({ completed_at: null });
    await controller.update('goals', request({ target_amount: 4 }), response().res);
    await controller.update('goals', request({ name: 'Casa nova' }), response().res);
    expect((await db.query('SELECT completed_at, color, icon FROM goals')).rows[0])
      .toEqual({ completed_at: expect.anything(), color: goal.color, icon: goal.icon });
    await controller.update('goals', request({ target_amount: 20 }), response().res);
    expect((await db.query('SELECT completed_at FROM goals')).rows[0]).toEqual({ completed_at: null });
    await db.exec('DELETE FROM goals WHERE id=1');
    expect((await db.query('SELECT * FROM goal_movements')).rows).toEqual([]);
  });

  it('isolates goal history and accounts by owner and never books a second bank movement', async () => {
    const accounts = await db.query<{id: number}>(`INSERT INTO accounts (user_id,name,type,initial_balance)
      VALUES (1,'Conta da meta','checking',99),(2,'Outra conta','checking',0) RETURNING id`);
    const account_id = accounts.rows[0]!.id;
    const goal = { name: 'Viagem', account_id, target_amount: 99 };
    await controller.create('goals', request(goal), response().res);
    const empty = response();
    await controller.goalHistory(request({}), empty.res);
    expect(empty.json).toHaveBeenCalledWith([]);
    await expect(controller.update('goals', request({account_id: accounts.rows[1]!.id}), response().res))
      .rejects.toMatchObject({ code: '23503', constraint: 'fk_goals_account_owner' });
    await controller.contributeToGoal(request({ amount: 99 }), response().res);
    const denied = response();
    await controller.goalHistory(request({}, 2), denied.res);
    await controller.withdrawFromGoal(request({ amount: 1 }, 2), denied.res);
    expect(denied.status.mock.calls).toEqual([[404], [404]]);
    expect((await readAccounts(1, account_id))[0]?.current_balance).toBe(99);
    const accountReq = request({});
    accountReq.params.id = String(account_id);
    const blocked = response();
    await controller.remove('accounts', accountReq, blocked.res);
    expect(blocked.status).toHaveBeenCalledWith(409);
    await controller.update('goals', request({ account_id: null }), response().res);
    const removed = response();
    await controller.remove('accounts', accountReq, removed.res);
    expect(removed.status).toHaveBeenCalledWith(204);
  });

  it('adds contributions without overwriting savings and rejects invalid or unauthorized amounts', async () => {
    await controller.create('goals', request({ name: 'Reserva', target_amount: 10 }), response().res);
    const add = async (amount: number, userId = 1) => {
      const { res, status } = response();
      await controller.contributeToGoal(request({ amount }, userId), res);
      return status.mock.calls[0]![0];
    };
    expect(await Promise.all([add(0.1), add(0.2)])).toEqual([200, 200]);
    expect(await add(0.1, 2)).toBe(404);
    for (const amount of [0, -1, 0.001, 9_999_999_999.99]) expect(await add(amount)).toBe(400);
    expect((await db.query('SELECT current_amount FROM goals')).rows).toEqual([{ current_amount: '0.30' }]);
  });
});

describe('accounts and internal transfers', () => {
  const controller = new FinancialController();
  const entry = { ...purchase, installments: 1, date: '2020-02-02', account_id: 1 };
  const transfer = { source_account_id: 1, destination_account_id: 2, amount: 0.29, date: '2020-02-03' };

  beforeEach(async () => {
    await db.exec(`TRUNCATE categories, personal_items, financial_snapshots, import_batches, category_rules, saved_filters, notification_reads, account_transfers, recurrences, transactions, goal_movements, goals, accounts RESTART IDENTITY;
      INSERT INTO accounts (user_id, name, type, initial_balance) VALUES
        (1, 'Corrente', 'checking', 100.10), (1, 'Carteira', 'cash', 0.20), (2, 'Outra', 'savings', 700)`);
  });

  function req(body: object = {}, id?: number, user = 1) {
    return { user: { id: user }, params: id === undefined ? {} : { id: String(id) }, body, query: body } as unknown as AuthRequest;
  }

  function response() {
    const status = vi.fn().mockReturnThis();
    const json = vi.fn().mockReturnThis();
    const res = { status, json, send: vi.fn() } as unknown as Response;
    return { status, json, res };
  }

  const balances = async () => (await readAccounts(1)).map(row => row.current_balance);
  const summary = () => service.getTransactionSummary(1, 2, 2020);

  it('imports into legacy enum and bigint columns without relying on implicit text casts', async () => {
    await db.exec(`CREATE TYPE legacy_import_type AS ENUM ('income','expense');
      ALTER TABLE transactions DROP CONSTRAINT transactions_type_check,
        ALTER COLUMN type TYPE legacy_import_type USING type::legacy_import_type,
        ALTER COLUMN user_id TYPE bigint, ALTER COLUMN account_id TYPE bigint`);
    try {
      const id = '332b4fd4-fcf4-4ce0-99cb-13a6b140ffcd';
      const row = { description:'Salário',category:'pagamento',type:'income' as const,amount:1.23,date:'2021-01-01',
        account_id:1,card:null,is_paid:true,reference:null };
      await commitImport(1,id,'banco.xlsx',[row]);
      expect((await reviewRows(1,[row]))[0]).toMatchObject({duplicate:'similar'});
      expect(await undoImport(1,id)).toMatchObject({removed:1});
    } finally {
      await db.exec(`ALTER TABLE transactions ALTER COLUMN type TYPE varchar(20) USING type::text,
        ALTER COLUMN user_id TYPE integer, ALTER COLUMN account_id TYPE integer,
        ADD CONSTRAINT transactions_type_check CHECK (type IN ('income','expense'));
        DROP TYPE legacy_import_type`);
    }
  });

  it('previews, rechecks and undoes only the owner’s imported rows', async () => {
    await service.createTransaction(1, purchase);
    await controller.create('categories', req({ name: 'Alimentacao', type: 'expense' }), response().res);
    const file = 'extrato.ofx';
    const id = 'b3913c18-7905-408f-99ca-f8722f442116';
    const row = { description:'Mercado Ramos',type:'expense' as const,amount:0.29,date:'2020-01-01',
      account_id:1,card:null,is_paid:true,reference:'ref1' };
    const copy = {...row,reference:null};
    const preview = await reviewRows(1,[row,row,copy]);
    expect(preview).toMatchObject([{duplicate:null,category:'alimentacao'}, {duplicate:'reference'}, {duplicate:'similar'}]);
    await expect(commitImport(1,id,file,[row,row])).rejects.toMatchObject({statusCode:409});
    await expect(reviewRows(1,[{...row,account_id:3}])).rejects.toMatchObject({statusCode:409});
    await commitImport(1,id,file,[row]);
    expect((await reviewRows(1,[{...row,description:'Alterada'}]))[0]!.duplicate).toBe('reference');
    await expect(commitImport(1,id,file,[copy])).rejects.toMatchObject({statusCode:409});
    expect((await readAccounts(1,1))[0]?.current_balance).toBe(99.81);
    expect(await undoImport(2,id)).toBeUndefined();
    const snapshot = JSON.parse(await financialBackup(1));
    expect(snapshot.import_batches[0].id).toBe(id);
    expect(snapshot.accounts).toHaveLength(2);
    expect(JSON.stringify(snapshot)).not.toContain('password');
    expect((await readTools(2))?.batches).toEqual([]);
    expect(await undoImport(1,id)).toMatchObject({removed:1});
    expect(await undoImport(1,id)).toBeUndefined();
    expect((await readAccounts(1,1))[0]?.current_balance).toBe(100.1);
    expect((await db.query('SELECT * FROM transactions')).rows).toHaveLength(3);
  });

  it('uses personal rules before history and rolls back mixed-owner bulk changes', async () => {
    await service.createTransaction(1, purchase);
    await db.exec(`INSERT INTO category_rules(user_id,pattern,kind,category) VALUES (1,'café','expense','lazer');
      INSERT INTO transactions(user_id,date,type,amount,category,description) VALUES
        (1,'2020-01-01','expense',50,'viagens','Café'), (2,'2020-01-01','expense',20,'lazer','Outro')`);
    const row = { description:'Cafe',type:'expense' as const,amount:23,date:'2020-02-10',
      account_id:null,card:null,is_paid:false,reference:null };
    expect((await reviewRows(1,[row]))[0]).toMatchObject({category:'lazer',source:'rule'});
    await db.exec('DELETE FROM category_rules');
    expect((await reviewRows(1,[row]))[0]).toMatchObject({category:'viagens',source:'history'});
    await expect(editBatch(1,{ids:[4,5],category:'casa'})).rejects.toMatchObject({statusCode:409});
    expect((await db.query('SELECT category FROM transactions WHERE id=4')).rows[0]).toMatchObject({category:'viagens'});
    expect(await editBatch(1,{ids:[1,4],category:'casa',account_id:1,is_paid:true})).toEqual({updated:2});
    await expect(editBatch(1,{ids:[4],account_id:3})).rejects.toMatchObject({statusCode:409});
  });

  it('reports compare inclusive periods, keep internal transfers neutral and isolate accounts and cards', async () => {
    await db.exec(`INSERT INTO account_transfers (user_id,source_account_id,destination_account_id,date,amount)
        VALUES (1,1,2,'2020-02-01',1.50);
      INSERT INTO transactions(user_id,description,amount,type,category,date,account_id,card,is_paid,recurrence_hidden) VALUES
        (1,'Antes',1.25,'income','trabalho','2019-12-31',1,NULL,true,false),
        (1,'Salário',10,'income','trabalho','2020-01-31',1,NULL,true,false),
        (1,'Mercado',0.29,'expense','compras','2020-02-01',1,'Verde',true,false),
        (1,'Feira',3,'expense','compras','2020-02-29',NULL,NULL,true,false),
        (1,'Vencida',9,'expense','compras','2020-02-29',1,'Verde',false,false),
        (1,'Pausada',100,'expense','compras','2020-02-15',1,'Verde',false,true),
        (2,'Outra',50,'expense','compras','2020-02-01',3,'Privado',true,false)`);
    const range = { start:'2020-02-01', end:'2020-02-29', compareStart:'2020-01-01', compareEnd:'2020-01-31', scope:'realized' as const };
    const result = await readAdvancedReport(1, range);
    expect(result?.opening).toEqual({ primary:111.55, comparison:101.55 });
    expect(result?.flows).toHaveLength(3);
    expect(result?.changes).toMatchObject([{period:'comparison',net:10},{period:'primary',net:-0.29},{period:'primary',net:-3}]);
    expect(result?.largest).toMatchObject([{description:'Feira'}, {description:'Mercado'}]);
    expect(result?.cards).not.toContain('Privado');
    const filtered = await readAdvancedReport(1, { ...range, scope:'all', account:'1', card:'Verde' });
    expect(filtered?.opening.primary).toBe(111.35);
    expect(filtered?.flows).toHaveLength(2);
    expect(filtered?.largest).toMatchObject([{description:'Vencida',realized:false},{description:'Mercado'}]);
    expect(filtered?.changes).toMatchObject([{net:10},{net:-1.79}]);
    expect((await readAdvancedReport(1, { ...range, account:'2' }))?.changes).toMatchObject([{net:1.5}]);
    expect((await readAdvancedReport(1, { ...range, account:'none', card:'' }))?.flows).toMatchObject([{ amount:3 }]);
    expect(await readAdvancedReport(1, { ...range, account:'3' })).toBeUndefined();
    for (const bad of [{ start:'2020-02-30' }, { compareEnd:'2019-01-01' }, {account:'-2'}]) {
      const invalid = response();
      await advancedReport(req({ ...range, ...bad }), invalid.res);
      expect(invalid.status).toHaveBeenCalledWith(400);
    }
  });

  it('filters transfer history by cycle without changing the account balances', async () => {
    const users = new UserRepository();
    await db.exec(`INSERT INTO account_transfers (user_id,source_account_id,destination_account_id,date,amount)
      VALUES (1,1,2,'2020-01-25',1.50), (1,1,2,'2020-02-25',2.50)`);
    const before = await balances();
    try {
      await users.updateCycleDay(1, 25);
      expect((await readTransfers(1, 2, 2020)).map(t => t.amount)).toEqual([1.5]);
      expect(await balances()).toEqual(before);
    } finally {
      await users.updateCycleDay(1, 1);
    }
  });

  it('accepts a negative opening balance and never counts the credit limit as income', async () => {
    const created = response();
    await controller.create('accounts', req({
      name: 'Cartão', type: 'credit_card', initial_balance: -10.29, credit_limit: 2000,
    }), created.res);
    expect(created.status).toHaveBeenCalledWith(201);
    expect(created.json.mock.calls[0]![0]).toMatchObject({ initial_balance: -10.29, current_balance: -10.29 });
    expect(await summary()).toMatchObject({ currentBalance: 90.01, totalIncome: 0, totalExpense: 0 });
  });

  it('reconciles opening balances, unassigned entries, payment changes and pending installments', async () => {
    expect(await summary()).toMatchObject({ currentBalance: 100.30, projectedBalance: 0, realizedBalance: 0 });
    await service.createTransaction(1, { ...entry, type: 'income', amount: 50 });
    await service.createTransaction(1, { ...entry, amount: 0.30 });
    await service.createTransaction(1, { ...entry, account_id: null, is_paid: true, amount: 1 });
    await service.createTransaction(1, { ...entry, date: '2099-01-01', account_id: 2, is_paid: true });
    expect(await balances()).toEqual([0.2, 150.1]);
    expect(await summary()).toMatchObject({ currentBalance: 149.30, unassignedBalance: -1, projectedBalance: 48.7, realizedBalance: 49 });
    await service.togglePaymentStatus(2, 1, true);
    expect(await balances()).toEqual([0.2, 149.8]);
    await service.updateTransaction(2, 1, { ...entry, amount: 0.3, account_id: 2 });
    expect(await balances()).toEqual([-0.1, 150.1]);
    await service.updateTransaction(2, 1, { ...entry, amount: 0.3, account_id: null });
    expect(await summary()).toMatchObject({ currentBalance: 149, unassignedBalance: -1.3 });
    const unassigned = await service.getTransactionsByUserId(1, { account_id: null, page: 1, pageSize: 20 });
    expect(unassigned.total).toBe(2);
  });

  it('assigns series to an account and preserves links on edits that omit account_id', async () => {
    await service.createTransaction(1, { ...purchase, account_id: 1 });
    await service.updateTransaction(2, 1, { ...purchase, amount: 33.33, date: '2026-02-15', account_id: 2 }, true);
    await service.updateTransaction(1, 1, { ...purchase, amount: 33.34, category: 'teste' }, true);
    const result = await service.getTransactionsByUserId(1, { account_id: 2, page: 1, pageSize: 10 });
    expect(result.total).toBe(2);
    expect(result.rows[0]).toMatchObject({ account_name: 'Carteira' });
    expect(await balances()).toEqual([0.2, 100.1]);
  });

  it('moves cents between accounts without changing income, expenses, the global balance or reports', async () => {
    await service.createTransaction(1, { ...entry, amount: 0.1, is_paid: true });
    const original = await summary();
    const create = response();
    await writeTransfer(req(transfer), create.res);
    expect(create.status).toHaveBeenCalledWith(201);
    expect(await balances()).toEqual([0.49, 99.71]);
    expect(await summary()).toEqual(original);
    const history = response();
    await listTransfers(req({ month: 2, year: 2020 }), history.res);
    expect(history.json.mock.calls[0]![0]).toMatchObject([{ source_name: 'Corrente', destination_name: 'Carteira', amount: 0.29, date: transfer.date }]);
    const report = response();
    await controller.report(req({ month: 2, year: 2020 }), report.res);
    expect(report.json.mock.calls[0]![0].byCategory).toEqual([{ category: 'compras', type: 'expense', total: '0.10' }]);
    await writeTransfer(req({ ...transfer, amount: 2 }, 1), response().res);
    expect(await balances()).toEqual([2.2, 98]);
    await writeTransfer(req({ ...transfer, date: '2099-02-02' }, 1), response().res);
    expect(await balances()).toEqual([0.2, 100]);
    expect(await readTransfers(1, 2, 2020)).toHaveLength(0);
    await writeTransfer(req(transfer, 1), response().res);
    await deleteTransfer(req({}, 1), response().res);
    expect(await balances()).toEqual([0.2, 100]);
    expect(await summary()).toEqual(original);
  });

  it('rejects invalid transfers and foreign accounts on transactions and transfers', async () => {
    await expect(service.createTransaction(1, { ...entry, account_id: 3 })).rejects.toThrow('conta');
    await service.createTransaction(1, entry);
    await expect(service.updateTransaction(1, 1, { ...entry, account_id: 3 })).rejects.toThrow('conta');
    for (const invalid of [{ amount: 0 }, { amount: -1 }, { amount: 0.001 }, { date: '2025-02-29' },
      { source_account_id: 2 }, { source_account_id: 3 }, { destination_account_id: 3 }, { destination_account_id: 999 }]) {
      const result = response();
      await writeTransfer(req({ ...transfer, ...invalid }), result.res);
      expect(result.status).toHaveBeenCalledWith(400);
    }
    expect(await readTransfers(1, 2, 2020)).toHaveLength(0);
    const created = response();
    await writeTransfer(req(transfer), created.res);
    const id = created.json.mock.calls[0]![0].id;
    expect(await readTransfers(2, 2, 2020)).toHaveLength(0);
    for (const handler of [writeTransfer, deleteTransfer]) {
      const result = response();
      await handler(req(transfer, id, 2), result.res);
      expect(result.status).toHaveBeenCalledWith(404);
    }
    expect(await balances()).toEqual([0.49, 99.81]);
  });

  it('pays a bill from one owned account without debiting previously paid purchases again', async () => {
    await db.exec("INSERT INTO cards (user_id, name) VALUES (1,'Teste') ON CONFLICT DO NOTHING");
    const { rows } = await db.query<{ id: number }>("SELECT id FROM cards WHERE name = 'Teste' AND user_id = 1");
    const id = rows[0]!.id;
    await service.createTransaction(1, { ...entry, card: 'Teste', is_paid: true, amount: 0.05 });
    await service.createTransaction(1, { ...entry, card: 'Teste', amount: 0.1 });
    const pay = (account_id: number) => controller.payCardBill(req({ month: 2, year: 2020, account_id }, id), response().res);
    await pay(3);
    expect(await balances()).toEqual([0.2, 100.05]);
    await pay(2);
    await pay(1);
    expect(await balances()).toEqual([0.1, 100.05]);
    expect(await summary()).toMatchObject({ currentBalance: 100.15, realizedBalance: -0.15 });
  });

  it('protects accounts with history and permits deleting an empty account', async () => {
    await writeTransfer(req(transfer), response().res);
    const blocked = response();
    await controller.remove('accounts', req({}, 2), blocked.res);
    expect(blocked.status).toHaveBeenCalledWith(409);
    await deleteTransfer(req({}, 1), response().res);
    await service.createTransaction(1, entry);
    const linked = response();
    await controller.remove('accounts', req({}, 1), linked.res);
    expect(linked.status).toHaveBeenCalledWith(409);
    const removed = response();
    await controller.remove('accounts', req({}, 2), removed.res);
    expect(removed.status).toHaveBeenCalledWith(204);
    expect(await balances()).toEqual([100.1]);
  });
});
