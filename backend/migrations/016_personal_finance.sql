SET LOCAL lock_timeout = '3s';

CREATE TABLE financial_snapshots (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  daily DATE,
  payload JSONB NOT NULL,
  UNIQUE(user_id,daily)
);

CREATE TABLE personal_items (
  id UUID PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('salary','pix','debt','asset','investment','reserve','envelope','check','holiday','favorite','limit')),
  account_id BIGINT,
  name VARCHAR(120) NOT NULL,
  amount NUMERIC(12,2) NOT NULL CHECK(amount >= 0),
  start_date DATE NOT NULL,
  details JSONB NOT NULL DEFAULT '{}',
  FOREIGN KEY(user_id,account_id) REFERENCES accounts(user_id,id)
);
CREATE INDEX personal_owner ON personal_items(user_id,kind);

ALTER TABLE transactions ADD COLUMN allocation JSONB,
  ADD COLUMN matched_batch UUID,
  ADD COLUMN matched_before JSONB,
  ADD COLUMN plan_month DATE,
  ADD COLUMN payment_group VARCHAR(36),
  ADD CONSTRAINT matched_owner FOREIGN KEY(user_id,matched_batch) REFERENCES import_batches(user_id,id);
CREATE UNIQUE INDEX confirmed_income_month ON transactions(user_id,installment_group_id,plan_month) WHERE plan_month IS NOT NULL;

ALTER TABLE category_rules ADD COLUMN min_amount NUMERIC(12,2), ADD COLUMN max_amount NUMERIC(12,2), ADD COLUMN card VARCHAR(120);
CREATE FUNCTION valid_allocation(parts jsonb, total numeric) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT AS $$
 SELECT count(*) BETWEEN 2 AND 50 AND sum(amount)=total AND bool_and(
   amount IS NOT NULL AND amount>0 AND amount=round(amount,2)
   AND category IS NOT NULL AND length(trim(category)) BETWEEN 1 AND 80)
 FROM jsonb_to_recordset(parts) AS x(amount numeric, category text)
$$;
ALTER TABLE transactions ADD CONSTRAINT allocation_total CHECK(allocation IS NULL OR (type::text='expense' AND valid_allocation(allocation,amount)));
