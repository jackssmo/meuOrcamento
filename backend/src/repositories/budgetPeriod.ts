// SQL fragments for budget queries. $1 is the authenticated user in each query.
// With a payday cycle, expenses follow the calendar and late income funds the
// following month. Keep the actual date for cash, invoices and daily history.
const paydayCycle = '(SELECT cycle_day FROM users WHERE id = $1) = 0';

export function budgetSpan(month = '$2', year = '$3') {
  const first = `make_date(${year}, ${month}, 1)`;
  return `CASE WHEN ${paydayCycle}
    THEN daterange(${first}, (${first} + interval '1 month')::date, '[)')
    ELSE budget_period($1::integer, ${month}, ${year}) END`;
}

export const budgetDate = `CASE WHEN ${paydayCycle} AND t.type = 'income'
  AND t.date >= budget_boundary(date_trunc('month', t.date::timestamp)::date, 0)
  THEN (date_trunc('month', t.date::timestamp) + interval '1 month')::date
  ELSE t.date END`;

export const inBudgetPeriod = `(${budgetDate}) <@ (SELECT ${budgetSpan()})`;
