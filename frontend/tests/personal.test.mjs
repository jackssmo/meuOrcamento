import { test } from "node:test";
import assert from "node:assert/strict";
import { simulate, computePlan } from "../src/utils/personal.ts";
test("closing dates, short months and cents mirror a real purchase", () => {
  const sim = simulate(100, 0, 3, 0, "2027-01-31", { closing_day: 30, due_day: 5 });
  assert.deepEqual(sim.parts, [
    { due: "2027-03-05", cents: 3334 },
    { due: "2027-04-05", cents: 3333 },
    { due: "2027-05-05", cents: 3333 },
  ]);
  assert.equal(simulate(100, 10, 1, 10, "2027-01-01").total, 9900);
  assert.equal(simulate(100, 110, 1, 0, "2027-01-01"), null);
});
test("assigns bills to the salary that precedes their due date", () => {
  const data = {
    today: "2026-12-31",
    items: [],
    entries: [{ type: "expense", date: "2026-12-04", due: "2027-01-05", amount: 300, is_paid: false }],
    expected: Array.from({ length: 13 }, (_, i) => ({
      kind: "salary",
      date: new Date(Date.UTC(2027, i + 1, 0)).toISOString().slice(0, 10),
      amount: 1000,
    })),
  };
  data.expected.unshift({ kind: "salary", date: "2026-12-31", amount: 1000 });
  const plan = computePlan(data, 0, false, true);
  assert.equal(plan.useSalary, true);
  assert.equal(plan.months[0].left, 70000);
  assert.equal(plan.months[1].left, 100000);
});
test("available excludes uncertain income, deducts envelopes and does not double count statements", () => {
  const data = {
    today: "2026-12-22",
    entries: [
      {
        type: "expense",
        amount: 100,
        date: "2026-11-15",
        due: "2026-12-24",
        is_paid: false,
        card: "A",
        installments: 3,
      },
      { type: "expense", amount: 20, date: "2026-12-01", is_paid: true },
      { type: "expense", amount: 20, date: "2026-12-21", due: "2027-01-05", is_paid: false, card: "A" },
    ],
    items: [{ kind: "envelope", amount: 200 }],
    expected: [
      { date: "2026-12-31", kind: "salary", amount: 2000 },
      { date: "2026-12-25", kind: "pix", amount: 500 },
    ],
  };
  const a = computePlan(data, 1200, false),
    b = computePlan(data, 1200, true);
  assert.equal(a.free, 90000);
  assert.equal(a.days, 9);
  assert.equal(a.daily, 10000);
  assert.equal(b.free, a.free);
  assert.equal(a.months[0].spent, 12000);
  assert.equal(a.months[1].spent, 2000);
  assert.equal(b.months[0].income - a.months[0].income, 50000);
});
