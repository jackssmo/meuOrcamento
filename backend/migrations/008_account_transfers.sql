CREATE UNIQUE INDEX IF NOT EXISTS uq_accounts_user_id ON accounts (user_id, id);

ALTER TABLE transactions ADD COLUMN IF NOT EXISTS account_id INTEGER REFERENCES accounts(id);

CREATE INDEX IF NOT EXISTS idx_transactions_user_account_date
  ON transactions (user_id, account_id, date);

-- Preserve legacy entries. Enforce ownership for new links and account changes.
ALTER TABLE transactions ADD CONSTRAINT fk_transactions_account_owner
  FOREIGN KEY (user_id, account_id) REFERENCES accounts (user_id, id) NOT VALID;

CREATE TABLE account_transfers (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  source_account_id INTEGER NOT NULL,
  destination_account_id INTEGER NOT NULL,
  amount DECIMAL(12,2) NOT NULL CHECK (amount > 0),
  date DATE NOT NULL,
  description VARCHAR(160) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (source_account_id <> destination_account_id),
  FOREIGN KEY (user_id, source_account_id) REFERENCES accounts (user_id, id),
  FOREIGN KEY (user_id, destination_account_id) REFERENCES accounts (user_id, id)
);

CREATE INDEX idx_transfers_user_date ON account_transfers (user_id, date DESC, id DESC);
CREATE INDEX idx_transfers_source ON account_transfers (user_id, source_account_id);
CREATE INDEX idx_transfers_destination ON account_transfers (user_id, destination_account_id);
