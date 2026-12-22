SET LOCAL lock_timeout = '3s';

ALTER TABLE transactions ADD COLUMN recurrence_hidden boolean NOT NULL DEFAULT false;

CREATE TABLE recurrences (
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id varchar(36) NOT NULL,
  type varchar(10) NOT NULL CHECK (type IN ('expense', 'income')),
  description varchar(255) NOT NULL,
  category varchar(80) NOT NULL,
  amount numeric(12, 2) NOT NULL,
  account_id integer,
  card varchar(120),
  frequency text NOT NULL CHECK (frequency IN ('weekly','biweekly','monthly','yearly')),
  start_date date NOT NULL,
  end_date date,
  anchor_date date NOT NULL,
  anchor_number integer NOT NULL DEFAULT 1,
  next_number integer NOT NULL DEFAULT 1,
  paused boolean NOT NULL DEFAULT false,
  ended boolean NOT NULL DEFAULT false,
  resume_date date,
  subscription boolean NOT NULL DEFAULT false,
  reminder_days smallint CHECK (reminder_days BETWEEN 0 AND 30),
  PRIMARY KEY (user_id, id),
  FOREIGN KEY (user_id, account_id) REFERENCES accounts(user_id, id),
  CHECK (end_date IS NULL OR end_date >= start_date)
);

-- Keep existing fixed entries finite, including series with deleted months.
INSERT INTO recurrences (user_id,id,type,description,category,amount,account_id,card,frequency,
                         start_date,end_date,anchor_date,next_number,ended)
SELECT DISTINCT ON (t.user_id,t.installment_group_id)
  t.user_id,t.installment_group_id,t.type,regexp_replace(t.description,' [(][0-9]+/[0-9]+[)]$',''),
  t.category,t.amount,a.id,t.card,'monthly',min(t.date) OVER series,max(t.date) OVER series,
  min(t.date) OVER series,coalesce(max(t.installment_number) OVER series,1)+1,true
FROM transactions t LEFT JOIN accounts a ON a.user_id=t.user_id AND a.id=t.account_id
WHERE t.is_fixed AND nullif(trim(t.installment_group_id),'') IS NOT NULL
WINDOW series AS (PARTITION BY t.user_id,t.installment_group_id)
ORDER BY t.user_id,t.installment_group_id,t.date DESC,t.id DESC;

-- Always compute from the original day to avoid drift after February.
CREATE FUNCTION recurrence_on(anchor_day date, cadence text, step integer, income boolean)
RETURNS date LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT CASE cadence
    WHEN 'weekly' THEN anchor_day + 7 * step
    WHEN 'biweekly' THEN anchor_day + 14 * step
    WHEN 'yearly' THEN (anchor_day + step * interval '1 year')::date
    ELSE CASE WHEN income AND anchor_day = budget_boundary(date_trunc('month',anchor_day::timestamp)::date, 0)
      THEN budget_boundary((date_trunc('month',anchor_day::timestamp) + step * interval '1 month')::date, 0)
      ELSE (anchor_day + step * interval '1 month')::date END
    END
$$;
