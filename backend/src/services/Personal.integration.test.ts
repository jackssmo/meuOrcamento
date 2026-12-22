import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { applyMigrations } from "../scripts/applyMigrations";
import { recover, snapshot } from "../repositories/RecoveryRepository";
import { financialBackup } from "../repositories/DataToolsRepository";
import {
  personalData,
  createItem,
  confirmIncome,
  settle,
  plannedIncome,
} from "../repositories/PersonalRepository";
import { reviewRows, commitImport, undoImport } from "../repositories/ImportRepository";
import { readAccounts } from "../repositories/AccountRepository";
import { readBudget } from "../repositories/BudgetRepository";
import { randomUUID } from "node:crypto";

const db = new PGlite();
vi.mock("../config/db", () => ({
  default: {
    query: (q: string, p: unknown[]) => db.query(q, p),
    connect: async () => ({ query: (q: string, p: unknown[]) => db.query(q, p), release: () => {} }),
  },
}));
beforeAll(async () => {
  await applyMigrations(db);
  await db.exec("INSERT INTO users(email,password_hash) VALUES('a','a'),('b','b')");
}, 30000);
beforeEach(async () => {
  await db.exec(`TRUNCATE accounts,transactions,personal_items,financial_snapshots,import_batches RESTART IDENTITY CASCADE;
    INSERT INTO accounts(name,type,user_id) VALUES('Conta','checking',1),('Outra','checking',2);
    INSERT INTO transactions(user_id,description,amount,type,category,date,account_id) VALUES
      (1,'Luz',100,'expense','casa','2024-02-02',1),(2,'Teste',50,'income','outros','2024-02-01',2)`);
});
afterAll(async () => {
  await db.close();
});
const plan = { name: "Salário", start_date: "2024-02-01", amount: 1500, account_id: 1, details: {} };
it("previews without writing, restores a single owner and preserves recovery points", async () => {
  await snapshot(1, true);
  await snapshot(1, true);
  await db.exec("DELETE FROM transactions WHERE user_id=1");
  const preview = await recover(1, { id: "1" });
  expect(preview.count.transactions).toBe(1);
  expect((await personalData(1)).entries).toHaveLength(0);
  await recover(1, { id: "1", confirm: preview.token });
  expect((await personalData(1)).entries).toHaveLength(1);
  expect((await db.query("SELECT * FROM transactions WHERE user_id=2")).rows).toHaveLength(1);
  expect((await db.query("SELECT * FROM financial_snapshots")).rows).toHaveLength(2);
  await expect(recover(2, { id: "1" })).rejects.toThrow();
  const file = JSON.parse(await financialBackup(1));
  file.transactions[0].account_id = 2;
  await expect(recover(1, { file })).rejects.toThrow();
  expect((await personalData(1)).entries).toHaveLength(1);
});
it("considers holidays, never credits expected PIX and confirms only once", async () => {
  await createItem(1, { ...plan, kind: "holiday", start_date: "2024-02-29" });
  await createItem(1, { ...plan, kind: "salary" });
  const { id } = await createItem(1, { ...plan, kind: "pix", details: { last: 10 } });
  const expected = await plannedIncome(1, "2024-02-01", "2024-02-29");
  expect(expected.map((r) => r.date)).toEqual(["2024-02-10", "2024-02-28"]);
  expect((await readAccounts(1))[0].current_balance).toBe(0);
  const confirm = { id, amount: 98.03, month: "2024-02-01", date: "2024-02-08" };
  await confirmIncome(1, confirm);
  await expect(confirmIncome(1, confirm)).rejects.toThrow();
  expect((await readAccounts(1))[0].current_balance).toBe(98.03);
  expect(await plannedIncome(1, "2024-02-01", "2024-02-29")).toHaveLength(1);
});
it("links and undoes the statement without deleting a manual purchase", async () => {
  const row = {
    amount: 100,
    description: "Energia",
    date: "2024-02-04",
    type: "expense" as const,
    account_id: 1,
    card: null,
    reference: "x",
    is_paid: true,
  };
  const id = randomUUID();
  expect((await reviewRows(1, [row]))[0]?.candidates[0]?.id).toBe(1);
  await expect(commitImport(1, id, "teste", [{ ...row, match: 2 }])).rejects.toThrow();
  await commitImport(1, id, "teste", [{ ...row, match: 1 }]);
  expect((await readAccounts(1))[0].current_balance).toBe(-100);
  expect((await db.query("SELECT * FROM transactions WHERE user_id=1")).rows).toHaveLength(1);
  await undoImport(1, id);
  expect((await readAccounts(1))[0].current_balance).toBe(0);
  expect((await personalData(1)).entries).toHaveLength(1);
});
it("flags a repeated CSV after a date shift and a divergent statement amount", async () => {
  const row = {
    amount: 100,
    description: "Conta de energia",
    date: "2024-02-03",
    type: "expense" as const,
    account_id: 1,
    card: null,
    reference: null,
    is_paid: true,
  };
  await commitImport(1, randomUUID(), "extrato.csv", [{ ...row, match: 1 }]);
  expect((await reviewRows(1, [row]))[0]?.duplicate).toBe("similar");
  expect(
    Number(
      (await reviewRows(1, [{ ...row, description: "Luz", date: "2024-02-02", amount: 90 }]))[0]?.difference,
    ),
  ).toBe(100);
});
it("materializes only outstanding debt and preserves cents in a partial payment", async () => {
  await createItem(1, {
    ...plan,
    kind: "debt",
    start_date: "2024-01-31",
    amount: 123.45,
    details: { count: 3, paid: 1, principal: 310 },
  });
  const rows = (await personalData(1)).entries;
  expect(rows[1].date).toBe("2024-02-29");
  expect(rows[2].date).toBe("2024-03-31");
  await settle(1, { id: rows[1].id, mode: "payment", amount: 23.45, account: 1 });
  expect((await readAccounts(1))[0].current_balance).toBe(-23.45);
  expect((await personalData(1)).entries.find((r: { id: number }) => r.id === rows[1].id).amount).toBe(100);
});
it("reuses imported income and validates a backup with personal records", async () => {
  const { id } = await createItem(1, { ...plan, kind: "salary" });
  await db.exec(
    "INSERT INTO transactions(user_id,description,amount,type,category,date,account_id) VALUES(1,'Empresa',1500,'income','salario','2024-02-29',1)",
  );
  await confirmIncome(1, { id, existing: 3, date: "2024-02-29", amount: 1500, month: "2024-02-01" });
  expect(await plannedIncome(1, "2024-02-01", "2024-02-29")).toHaveLength(0);
  expect((await readAccounts(1))[0].current_balance).toBe(1500);
  const file = JSON.parse(await financialBackup(1));
  expect((await recover(1, { file })).count.personal_items).toBe(1);
});
it("keeps one bank transaction while distributing category costs", async () => {
  const set = (amount: number) =>
    db.query("UPDATE transactions SET allocation=$1 WHERE id=1", [
      JSON.stringify([
        { category: "a", amount },
        { category: "b", amount: 30 },
      ]),
    ]);
  await expect(set(80)).rejects.toThrow();
  await set(70);
  const data = await readBudget(1, { month: 2, year: 2024 });
  expect(data.unplanned).toEqual([
    { category: "a", spent_amount: 70 },
    { category: "b", spent_amount: 30 },
  ]);
});
