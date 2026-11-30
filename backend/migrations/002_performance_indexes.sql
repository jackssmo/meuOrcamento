ALTER TABLE transactions
  ADD COLUMN IF NOT EXISTS category VARCHAR(80) NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_transactions_user_date
  ON transactions(user_id, date);
CREATE INDEX IF NOT EXISTS idx_transactions_user_type_date
  ON transactions(user_id, type, date);
CREATE INDEX IF NOT EXISTS idx_transactions_user_category
  ON transactions(user_id, category);
