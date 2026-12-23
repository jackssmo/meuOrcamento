import { test } from "node:test";
import assert from "node:assert/strict";
import { QueryObserver } from "@tanstack/react-query";
import { createFinancialClient, keys, refreshAfterChange } from "../src/services/financialCache.ts";

const december = { year: 2026, month: 12, page: 1, pageSize: 20 };

function session(t) {
  const client = createFinancialClient();
  t.after(() => client.clear());
  return client;
}

test("category choices follow saved categories and transaction history", async t => {
  const client = session(t);
  for (const change of ["categories", "transactions"]) {
    client.setQueryData(keys.categoryOptions, []);
    client.setQueryData(["suggestion", "expense", "mercado"], "old");
    await refreshAfterChange(client, change);
    assert.equal(client.getQueryData(keys.categoryOptions), undefined);
    assert.equal(client.getQueryData(["suggestion", "expense", "mercado"]), undefined);
  }
});

test("advanced reports refresh when balances or transactions change", async t => {
  const client = session(t);
  for (const change of ["accounts", "transfers", "cards", "transactions"]) {
    const report = keys.advanced({start:"2025-01-01", end:"2025-12-31", compareStart:"2024-01-01", compareEnd:"2024-12-31", scope:"realized"});
    client.setQueryData(report, 1);
    await refreshAfterChange(client, change);
    assert.equal(client.getQueryData(report), undefined);
  }
});

test("calendar and forecast refresh on transactions, account and card changes", async t => {
  const client = session(t);
  for (const change of ["transactions", "accounts", "cards"]) {
    const monthly = keys.timeline({ month: 4, year: 2027 });
    client.setQueryData(monthly, 1);
    client.setQueryData(keys.timeline(), 2);
    await refreshAfterChange(client, change);
    assert.equal(client.getQueryData(monthly), undefined);
    assert.equal(client.getQueryData(keys.timeline()), undefined);
  }
});

test("one read per fresh key, with separate months, filters, pages and sessions", async t => {
  const client = session(t);
  let reads = 0;
  const fetch = params => client.fetchQuery({
    queryKey: keys.transactions(params),
    queryFn: async () => ++reads,
  });
  assert.deepEqual(await Promise.all([fetch(december), fetch({ ...december })]), [1, 1]);
  assert.equal(await fetch(december), 1);
  assert.equal(await fetch({ ...december, month: 11 }), 2);
  assert.equal(await fetch({ ...december, page: 2 }), 3);
  assert.equal(await fetch({ ...december, status: "pending" }), 4);
  assert.equal(await fetch({ ...december, search: "café" }), 5);
  assert.equal(session(t).getQueryData(keys.transactions(december)), undefined);
});

test("a goal contribution refreshes only active goals", async t => {
  const client = session(t);
  client.setQueryData(keys.cards, 12);
  client.setQueryData(keys.goals, 1);
  const observer = new QueryObserver(client, { queryKey: keys.goals, queryFn: async () => 2 });
  const stop = observer.subscribe(() => {});
  await refreshAfterChange(client, "goals");
  assert.equal(client.getQueryData(keys.goals), 2);
  assert.equal(client.getQueryData(keys.cards), 12);
  assert.equal(client.getQueryState(keys.cards).isInvalidated, false);
  stop();
});

test("a transaction clears cached installments, limits, reports and all current balances", async t => {
  const client = session(t);
  const changed = [
    keys.budgets(12, 2026), keys.budgets(1, 2027),
    keys.summary(12, 2026), keys.summary(1, 2027), keys.monthly(12, 2026), keys.annual(2027), keys.bill(2, 1, 2027), keys.recurrences,
    keys.transactions(december), keys.transactions({ ...december, month: 1, year: 2027 }), keys.cards, keys.accounts,
  ];
  const untouched = [keys.categories, keys.goals, keys.transfers(12, 2026)];
  for (const key of [...changed, ...untouched]) client.setQueryData(key, 10);
  await refreshAfterChange(client, "transactions");
  for (const key of changed) assert.equal(client.getQueryData(key), undefined);
  for (const key of untouched) assert.equal(client.getQueryData(key), 10);
});

test("a budget edit refreshes later carryovers without touching account balances", async t => {
  const client = session(t);
  const earlier = keys.budgets(12, 2026);
  const later = keys.budgets(1, 2027);
  for (const key of [earlier, later, keys.accounts]) client.setQueryData(key, 1);
  await refreshAfterChange(client, "budgets");
  assert.equal(client.getQueryData(earlier), undefined);
  assert.equal(client.getQueryData(later), undefined);
  assert.equal(client.getQueryData(keys.accounts), 1);
});

test("an older read cannot restore data after a write", async t => {
  const client = session(t);
  let release;
  const delayed = new Promise(resolve => { release = resolve; });
  let calls = 0;
  const observer = new QueryObserver(client, {
    queryKey: keys.cards,
    queryFn: async () => ++calls === 1 ? delayed : 50,
  });
  const stop = observer.subscribe(() => {});
  await refreshAfterChange(client, "cards");
  release(100);
  await delayed;
  assert.equal(client.getQueryData(keys.cards), 50);
  stop();
});

test("transfers refresh both accounts and transfer history without invalidating reports", async t => {
  const client = session(t);
  const history = keys.transfers(12, 2026);
  const summary = keys.summary(12, 2026);
  const report = keys.monthly(12, 2026);
  const list = keys.transactions(december);
  for (const key of [keys.accounts, history, summary, report, list]) client.setQueryData(key, 5);
  await refreshAfterChange(client, "transfers");
  for (const key of [keys.accounts, history]) assert.equal(client.getQueryData(key), undefined);
  for (const key of [summary, report, list]) assert.equal(client.getQueryData(key), 5);
  await refreshAfterChange(client, "accounts");
  for (const key of [summary, list]) assert.equal(client.getQueryData(key), undefined);
});

test("categories and accounts do not invalidate one another", async t => {
  const client = session(t);
  client.setQueryData(keys.accounts, 1);
  client.setQueryData(keys.categories, 2);
  await refreshAfterChange(client, "categories");
  assert.equal(client.getQueryData(keys.categories), undefined);
  assert.equal(client.getQueryData(keys.accounts), 1);
  await refreshAfterChange(client, "accounts");
  assert.equal(client.getQueryData(keys.accounts), undefined);
});
