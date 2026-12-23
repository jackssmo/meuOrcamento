import { convertRows, guessColumns, parseText, transactionCsv, readBankFile } from "../src/utils/bankFiles.ts";
import * as Excel from "@e965/xlsx";

function parseBank(text, format = "csv") {
  const sheet = parseText(text,format);
  return convertRows(sheet,guessColumns(sheet.columns),[],[],"",false);
}

test("CSV handles Brazilian amounts, escaped text, invalid dates, credits and debit columns", () => {
  const data = parseBank('Data;Descrição;Valor\n29/02/2024;"Café; leite";-1.234,56\n2024-03-01;Venda;R$ 0,29\n31/02/2024;Erro;1\n2024-02-01;Erro;0,001');
  assert.equal(data.errors.length, 2);
  assert.equal(data.rows[0].description,"Café; leite");
  assert.equal(data.rows[0].amount,1234.56);
  assert.equal(data.rows[0].type,"expense");
  assert.equal(data.rows[1].amount,0.29);
  assert.equal(data.rows[1].type,"income");
  const split = parseBank("Date,Description,Debit,Credit\n2026-03-01,Food,7.88,\n2026-03-02,Salary,,80");
  assert.deepEqual(split.rows.map(r=>r.type),["expense","income"]);
});

test("OFX handles legacy SGML and closed tags with local posting day and reference", () => {
  const ofx = parseBank("<OFX><STMTTRN><DTPOSTED>20260131000000[-3:BRT]<TRNAMT>-20.15<FITID>abc<NAME>A &amp; B</STMTTRN><STMTTRN><DTPOSTED>20260202</DTPOSTED><TRNAMT>40</TRNAMT><MEMO>Pix</MEMO></STMTTRN></OFX>","ofx");
  assert.equal(ofx.rows[0].date,"2026-01-31");
  assert.equal(ofx.rows[0].reference,"abc");
  assert.equal(ofx.rows[0].description,"A & B");
  assert.equal(ofx.rows[1].type,"income");
});

test("Excel imports real dates and numeric amounts from XLS and XLSX", async () => {
  for (const bookType of ["xls","xlsx"]) {
    const book=Excel.utils.book_new();
    const sheet=Excel.utils.aoa_to_sheet([["Data","Descrição","Valor"],[45351,"Mercado",-23.45]]);
    sheet.A2.z="dd/mm/yyyy";
    Excel.utils.book_append_sheet(book,sheet,"Conta");
    const file=new File([Excel.write(book,{bookType,type:"array"})],"conta."+bookType);
    const [first]=await readBankFile(file);
    const result=convertRows(first,guessColumns(first.columns),[],[],"",false);
    assert.equal(result.rows[0].date,"2024-02-29");
    assert.equal(result.rows[0].amount,23.45);
  }
});

test("CSV export keeps cent values and neutralizes spreadsheet formulas", () => {
  const csv=transactionCsv([{description:"=1+2",date:"2026-02-02",category:"compras",amount:1.05,type:"expense",is_paid:false}]);
  assert.ok(csv.includes("'=1+2"));
  const rows=parseBank(csv).rows;
  assert.equal(rows[0].is_paid,false);
  assert.equal(rows[0].amount,1.05);
  assert.equal(rows[0].type,"expense");
});

import { displayName } from "../src/utils/transactionDisplay.ts";
test("category labels support personal names with accents and older transaction keys", () => {
  assert.equal(displayName("manutenção elétrica"), "Manutenção Elétrica");
  assert.equal(displayName("impostos"), "Impostos");
  assert.equal(displayName("alimentacao"), "Alimentação");
});

import { buildReport, presetRange, savingsRate, rateChange } from "../src/utils/advancedReport.ts";
import { calendarDays, forecast } from "../src/utils/timeline.ts";
import { budgetProgress, budgetTotals, transferable } from "../src/utils/budgets.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { financeToday, formatDate, goalPlan, goalProgress, splitAmountInCents } from "../src/utils/formatters.ts";
import { cardLimits, cardReport } from "../src/utils/cardReport.ts";
import { subscriptionCosts, similarCharge, dueLabel } from "../src/utils/recurrences.ts";
import { billDates, billForPurchase, billStatus, budgetChartDates, cycleDates, expenseCycleDay, LAST_WEEKDAY, periodForDate, recurringDate } from "../src/utils/financialCycle.ts";

test("reports follow the salary cycle, preserve cents and keep the portfolio independent of spending filters", () => {
  assert.deepEqual(presetRange("2026",25), {start:"2025-12-25",end:"2026-12-24"});
  assert.deepEqual(presetRange("2024-02",1), {start:"2024-02-01",end:"2024-02-29"});
  const params = {...presetRange("2026",25), compareStart:"2024-12-25",compareEnd:"2025-12-24",scope:"realized"};
  const base = {period:"primary", category:"casa", type:"expense", card:"Azul", account:"Teste",account_id:"1"};
  const data = {
    today:"2026-01-30",opening:{primary:10.01,comparison:-4},
    changes:[{period:"primary", date:"2025-12-25",net:0.2},{period:"primary", date:"2026-01-26",net:-1}],
    flows:[
      {...base,period:"comparison",date:"2025-12-24",amount:5},
      {...base,date:"2025-12-25",amount:0.1},
      {...base,date:"2026-01-24",amount:0.2},
      {...base,date:"2026-01-24",amount:1,type:"income",card:null},
      {...base,date:"2026-01-25",amount:2},
    ],largest:[],
  };
  const r=buildReport(data, params, "year",25);
  assert.equal(r.primary.points.length,12);
  assert.equal(r.primary.points[0].categories.get("casa"),30);
  assert.equal(r.primary.points[1].categories.get("casa"),200);
  assert.equal(r.primary.points[0].wealth,1021);
  assert.equal(r.primary.closing,921);
  assert.equal(r.primary.points[2].wealth,null);
  assert.equal(r.comparison.closing,-400);
  assert.equal(r.cards[0].primary.expense,230);
  assert.equal(r.accounts[0].comparison.expense,500);
  assert.equal(savingsRate(r.primary.points[0]),70);
  assert.equal(savingsRate(r.primary.points[1]),null);
  assert.equal(savingsRate(r.primary.total),-130);
  assert.equal(rateChange(r.primary.points[0], r.primary.total), "+200 p.p.");
  assert.equal(rateChange(r.primary.points[0], r.primary.points[1]), "—");
});

test("custom reports preserve partial months and independent comparison windows", () => {
  const data = {today:"2026-01-21",opening:{primary:0,comparison:1},changes:[],flows:[],largest:[]};
  const r = buildReport(data,{ start:"2024-02-29",end:"2024-03-02",compareStart:"2024-03-01",compareEnd:"2024-03-01" },"custom",25);
  assert.deepEqual(r.primary.points.map(p => [p.start,p.end]),[["2024-02-29","2024-02-29"],["2024-03-01","2024-03-02"]]);
  assert.equal(r.comparison.points.length,1);
  assert.equal(r.comparison.points[0].wealth,100);
});

test("calendar separates charges from their bills, including partially settled cards", () => {
  const charge = { date: "2028-02-01", type: "expense", recurring: true, amount: 0.29, card: "Azul", due: "2028-02-29" };
  const days = calendarDays(cycleDates(2, 2028, 1), [
    charge, { ...charge, paid: true, amount: 0.11, date: "2028-01-30" },
    { date: charge.date, type: "income", amount: 3 },
  ]);
  assert.equal(days.length, 29);
  assert.equal(days[0].income, 300);
  assert.equal(days[0].expense, 29);
  assert.ok(days[0].recurring && days[0].pending && days[28].pending);
  assert.deepEqual(days[28].bills.get("Azul"), { total: 40, pending: 29 });
  assert.equal(days[28].expense, 0);
});

test("daily projection counts unpaid cards at maturity once and handles overdue amounts and future payments", () => {
  const today = "2027-11-30";
  const charge = { date: "2027-11-25", amount: 8.01, type: "expense", card: "Azul", due: "2027-12-02", paid: false };
  const data = { today, until: "2028-11-30", currentBalance: 10, entries: [
    charge, { ...charge, amount: 0.1 }, { ...charge, paid: true },
    { date: "2027-11-01", type: "expense", amount: 1.9 },
    { date: "2027-12-01", type: "expense", amount: 0.29, paid: true },
    { date: "2027-12-03", type: "income", paid: true, amount: 9.02, recurring: true },
    { date: today, type: "income", paid: true, amount: 20 },
    { date: "2028-01-01", type: "expense", amount: 1 },
    { date: "2028-11-30", type: "income", amount: 90 },
  ] };
  const result = forecast(data, 30);
  assert.equal(result.overdue, 190);
  assert.equal(result.days[0].balance, 810);
  assert.equal(result.days[1].confirmed, 971);
  assert.equal(result.days[2].items.length, 1);
  assert.equal(result.days[2].items[0].purchases.length, 2);
  assert.equal(result.days[2].balance, -30);
  assert.equal(result.firstNegative, 2);
  assert.equal(result.days[3].balance, 872);
  assert.equal(result.days[3].confirmed, 971);
  assert.equal(result.days.at(-1).balance, 872);
  for (const horizon of [30, 60, 90]) assert.equal(forecast(data, horizon).days.length, horizon);
  const annual = forecast(data, "year");
  assert.equal(annual.days.length, 366);
  assert.equal(annual.days.at(-1).balance, 772);
  assert.equal(annual.days.at(-1).date, "2028-11-29");
  assert.equal(forecast({ ...data, entries: [] }, 30).firstNegative, -1);
});

test("goal plan counts available deposit months and rounds up only the monthly cents", () => {
  const plan = (due, saved = 0) => goalPlan(saved, 100, due, "2026-12-21");
  assert.deepEqual(plan("2027-02-01"), { status: "active", months: 3, percent: 0, monthly: 33.34, remaining: 100 });
  assert.equal(plan("2026-12-21", 99.99).monthly, 0.01);
  assert.equal(plan("2026-12-20").status, "overdue");
  assert.equal(plan("2026-12-20").monthly, null);
  assert.equal(plan(null).months, null);
  assert.equal(plan(null).monthly, null);
  assert.equal(plan("2026-12-20", 101).status, "completed");
  assert.equal(plan("2026-12-21", 100).months, 0);
});

test("budget thresholds, exhausted limits, overspending and transferable cents", () => {
  function progress(amount, spent_amount, carried_amount = 0) {
    return budgetProgress({ amount, spent_amount, carried_amount });
  }
  assert.equal(progress(800, 639.99).level, "ok");
  assert.equal(progress(800, 640).level, "warning");
  assert.equal(progress(800, 640).percent, 80);
  assert.equal(progress(400, 200).percent, 50);
  assert.equal(progress(300, 350).percent, 117);
  assert.equal(progress(300, 350).width, 100);
  assert.equal(progress(500, 150).percent, 30);
  assert.equal(progress(500, 499.99).level, "warning");
  assert.equal(progress(500, 500).level, "full");
  assert.equal(progress(500, 500, 200).level, "ok");
  assert.equal(progress(0, 0).level, "ok");
  assert.equal(progress(0, 1).level, "over");
  assert.equal(transferable({ amount: 90, remaining_amount: 100 }), 90);
  assert.equal(transferable({ amount: 30, remaining_amount: -0.01 }), 0);
  assert.equal(transferable({ amount: 30, remaining_amount: 1.01 }), 1.01);
  const totals = budgetTotals({
    budgets: [0.1, 0.2].map(amount => ({amount, spent_amount: 0, remaining_amount: amount, carried_amount: 0})),
    unplanned:[{spent_amount: 0.1},{spent_amount: 0.2}],
  });
  assert.equal(totals.amount, 0.3);
  assert.equal(totals.remaining_amount, 0.3);
  assert.equal(totals.unplanned, 0.3);
});

test("subscription estimates exclude paused, finished and non-subscription expenses", () => {
  const item = { id: "a", description: "Música Plus", type: "expense", amount: 10.01, frequency: "monthly", subscription: true };
  const items = [item, { ...item, paused: true }, { ...item, finished: true }, { ...item, subscription: false }];
  assert.deepEqual(subscriptionCosts(items), { monthly: 10.01, annual: 120.12 });
  assert.deepEqual(subscriptionCosts([{ ...item, amount: 1, frequency: "weekly" }, { ...item, amount: 1, frequency: "biweekly" },
    { ...item, amount: 42, frequency: "yearly" }]), { monthly: 10, annual: 120 });
  assert.equal(similarCharge([item], "  musica  PLUS ", 10.01), item);
  assert.equal(similarCharge([item], "Música Plus", 10.01, "a"), undefined);
  assert.equal(similarCharge([item], "Música Plus", 11), undefined);
  assert.equal(dueLabel(-1), "Em atraso");
  assert.equal(dueLabel(0), "Vence hoje");
  assert.equal(dueLabel(1), "Vence amanhã");
  assert.equal(recurringDate("2024-02-29", 1, true, "yearly"), "2025-02-28");
  assert.equal(recurringDate("2026-12-24", 1, false, "biweekly"), "2027-01-07");
});

test("monthly previews clamp expenses and follow the last weekday for salaries", () => {
  assert.equal(recurringDate("2025-01-31", 1, false), "2025-02-28");
  assert.equal(recurringDate("2025-01-31", 2, false), "2025-03-31");
  assert.equal(recurringDate("2026-12-31", 2, true), "2027-02-26");
  assert.equal(recurringDate("2026-12-31", 2, false), "2027-02-28");
  assert.equal(recurringDate("", 1, false), "");
});

test("bill periods and previews agree on cutoffs, year changes and leap days", () => {
  const card = { closing_day: 25, due_day: 5 };
  assert.deepEqual(billDates(card, 1, 2027), { start: "2026-11-26", close: "2026-12-25", due: "2027-01-05" });
  assert.equal(billForPurchase(card, "2026-12-25"), "2027-01-05");
  assert.equal(billForPurchase(card, "2026-12-26"), "2027-02-05");
  assert.equal(billDates({}, 1, 2027), null);
  assert.equal(billForPurchase({}, "2026-12-25"), null);
  assert.equal(billForPurchase({ closing_day: 29, due_day: 31 }, "2025-02-28", 30), "2025-03-31");
  for (const closing_day of [1, 25, 29, 31]) {
    for (const due_day of [5, 25, 31]) {
      const days = { closing_day, due_day };
      for (const year of [2024, 2025]) {
        for (let month = 1; month <= 12; month++) {
          const { start, close, due } = billDates(days, month, year);
          assert.equal(billForPurchase(days, start), due);
          assert.equal(billForPurchase(days, close), due);
          assert.equal(Date.parse(billDates(days, month + 1, year).start) - Date.parse(close), 86400000);
        }
      }
    }
  }
});

test("bill status reflects pending balance and the local date", () => {
  const dates = billDates({ closing_day: 10, due_day: 15 }, 3, 2026);
  assert.equal(billStatus(dates, 100, 40, "2026-03-10"), "Aberta");
  assert.equal(billStatus(dates, 100, 40, "2026-03-11"), "Fechada");
  assert.equal(billStatus(dates, 100, 40, "2026-03-15"), "Vence hoje");
  assert.equal(billStatus(dates, 100, 40, "2026-03-16"), "Vencida");
  assert.equal(billStatus(dates, 100, 0, "2026-03-16"), "Paga");
  assert.equal(billStatus(null, 100, 40, "2026-03-16"), "Pendente");
});

test("the salary starts the next budget, including at the turn of the year", () => {
  assert.deepEqual(periodForDate("2026-12-24", 25), { month: 12, year: 2026 });
  assert.deepEqual(periodForDate("2026-12-25", 25), { month: 1, year: 2027 });
  assert.deepEqual(periodForDate("2026-12-25", 1), { month: 12, year: 2026 });
  const dates = cycleDates(1, 2027, 25);
  assert.equal(dates[0], "2026-12-25");
  assert.equal(dates.at(-1), "2027-01-24");
  assert.equal(cycleDates(0, 2027, 25)[0], "2026-11-25");
});

test("payday keeps installments in their calendar month and shows both ends of the chart", () => {
  const day = expenseCycleDay(LAST_WEEKDAY);
  assert.deepEqual(periodForDate("2026-11-30", day), { month: 11, year: 2026 });
  assert.deepEqual(periodForDate("2026-11-30", LAST_WEEKDAY), { month: 12, year: 2026 });
  assert.deepEqual(periodForDate("2026-12-31", day), { month: 12, year: 2026 });
  assert.deepEqual(periodForDate("2027-01-31", day), { month: 1, year: 2027 });
  assert.deepEqual(budgetChartDates(12, 2026, LAST_WEEKDAY), ["2026-11-30", ...cycleDates(12, 2026, 1)]);
  assert.deepEqual(budgetChartDates(2, 2027, LAST_WEEKDAY).slice(0, 4),
    ["2027-01-29", "2027-01-30", "2027-01-31", "2027-02-01"]);
  assert.deepEqual(presetRange("2026-11", LAST_WEEKDAY), { start: "2026-11-01", end: "2026-11-30" });
  assert.deepEqual(presetRange("2026", LAST_WEEKDAY), { start: "2026-01-01", end: "2026-12-31" });
  assert.equal(expenseCycleDay(25), 25);
  assert.deepEqual(budgetChartDates(12, 2026, 25), cycleDates(12, 2026, 25));
});

test("last weekday separates January and February paydays across weekend cutoffs", () => {
  for (const [year, january, february] of [[2026, 30, 27], [2027, 29, 26]]) {
    const paydays = [year + "-01-" + january, year + "-02-" + february, year + "-03-31"];
    for (const [index, payday] of paydays.entries()) {
      const month = index + 2;
      assert.deepEqual(periodForDate(payday, LAST_WEEKDAY), { month, year });
      const dates = cycleDates(month, year, LAST_WEEKDAY);
      assert.equal(dates[0], payday);
      assert.deepEqual(paydays.filter(date => dates.includes(date)), [payday]);
    }
  }
  assert.deepEqual(periodForDate("2028-12-29", LAST_WEEKDAY), { month: 1, year: 2029 });
  assert.equal(cycleDates(3, 2024, LAST_WEEKDAY)[0], "2024-02-29");
});

test("cycles cover every day exactly once, including short months and leap days", () => {
  for (const day of [LAST_WEEKDAY, 1, 2, 25, 28, 29, 30, 31]) {
    let last;
    for (const year of [2024, 2025]) {
      for (let month = 1; month <= 12; month++) {
        for (const iso of cycleDates(month, year, day)) {
          assert.deepEqual(periodForDate(iso, day), { month, year });
          if (last) assert.equal(Date.parse(iso) - Date.parse(last), 86400000);
          last = iso;
        }
      }
    }
  }
});

test("the calendar changes at midnight in São Paulo", () => {
  assert.deepEqual(financeToday(new Date("2026-01-01T02:59:59Z")), { year: 2025, month: 12, iso: "2025-12-31" });
  assert.equal(financeToday(new Date("2026-01-01T03:00:00Z")).iso, "2026-01-01");
  assert.equal(formatDate("2024-02-29"), "29/02/2024");
});

test("installments and the last cent of a savings goal", () => {
  assert.deepEqual(splitAmountInCents(100, 3), [3334, 3333, 3333]);
  assert.deepEqual(splitAmountInCents(0.02, 3), []);
  assert.deepEqual(goalProgress(99.99, 100), { percent: 99, remaining: 0.01 });
  assert.deepEqual(goalProgress(101, 100), { percent: 100, remaining: 0 });
});

test("the bill, pending amount and credit limit have distinct totals", () => {
  const bill = cardReport([{ card: "Inter", total: "1.30", unpaid_total: "0.20" }]);
  assert.equal(bill.total.Inter, 1.3);
  assert.equal(bill.pending.Inter, 0.2);
  assert.equal(cardLimits({ credit_limit: 0.3, used_limit: 0.1 }).available, 0.2);
  assert.equal(cardLimits({ credit_limit: 0.3, used_limit: 0.3 }).available, 0);
  assert.deepEqual(cardLimits({ credit_limit: 0.3, used_limit: 0.33 }), {
    limit: 0.3, used: 0.33, available: -0.03, usagePercentage: 110, isOverLimit: true,
  });
});
