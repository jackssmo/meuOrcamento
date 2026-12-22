SET LOCAL lock_timeout = '3s';

-- 0 follows the same Monday-to-Friday rule as recurring income.
ALTER TABLE users DROP CONSTRAINT users_cycle_day_check,
  ADD CONSTRAINT users_cycle_day_check CHECK (cycle_day BETWEEN 0 AND 31);

CREATE FUNCTION budget_boundary(month_start date, day_of_month integer)
RETURNS date LANGUAGE sql IMMUTABLE STRICT AS $$
  WITH days AS (SELECT (month_start + interval '1 month')::date - 1 AS last_day)
  SELECT CASE WHEN day_of_month = 0 THEN
    last_day - GREATEST(EXTRACT(ISODOW FROM last_day)::integer - 5, 0)
  ELSE
    LEAST(month_start + (day_of_month - 1), last_day)
  END FROM days
$$;

CREATE OR REPLACE FUNCTION budget_period(owner_id integer, period_month integer, period_year integer)
RETURNS daterange LANGUAGE sql STABLE STRICT AS $$
  WITH preference AS (
    SELECT make_date(period_year, period_month, 1) AS first_day, cycle_day
    FROM users WHERE id = owner_id
  )
  SELECT CASE WHEN cycle_day = 1 THEN
    daterange(first_day, (first_day + interval '1 month')::date, '[)')
  ELSE
    daterange(
      budget_boundary((first_day - interval '1 month')::date, cycle_day),
      budget_boundary(first_day, cycle_day),
      '[)'
    )
  END FROM preference
$$;
