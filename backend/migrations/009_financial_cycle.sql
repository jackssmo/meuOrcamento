ALTER TABLE users ADD COLUMN IF NOT EXISTS cycle_day SMALLINT NOT NULL DEFAULT 1
  CHECK (cycle_day BETWEEN 1 AND 31);

-- Day 1 uses the calendar month. Other cycles take the name of the month
-- they end in. Clamp each boundary separately so adjacent cycles always meet.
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
      LEAST((first_day - interval '1 month')::date + (cycle_day - 1), first_day - 1),
      LEAST(first_day + (cycle_day - 1), (first_day + interval '1 month')::date - 1),
      '[)'
    )
  END FROM preference
$$;
