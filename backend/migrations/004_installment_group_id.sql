ALTER TABLE transactions
  ADD COLUMN IF NOT EXISTS installment_group_id VARCHAR(36);

CREATE INDEX IF NOT EXISTS idx_transactions_installment_group
  ON transactions(user_id, installment_group_id);
