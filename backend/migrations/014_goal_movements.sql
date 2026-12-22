SET LOCAL lock_timeout = '3s';

ALTER TABLE goals
  ADD COLUMN account_id BIGINT,
  ADD COLUMN completed_at DATE,
  ADD COLUMN color VARCHAR(7) NOT NULL DEFAULT '#236344',
  ADD COLUMN icon VARCHAR(20) NOT NULL DEFAULT 'piggy',
  ADD CONSTRAINT fk_goals_account_owner FOREIGN KEY (user_id, account_id) REFERENCES accounts (user_id, id);

CREATE INDEX idx_goals_user_account ON goals (user_id, account_id);

CREATE TABLE goal_movements (
  id BIGSERIAL PRIMARY KEY,
  goal_id BIGINT NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  kind VARCHAR(16) NOT NULL CHECK (kind IN ('opening', 'contribution', 'withdrawal')),
  amount DECIMAL(12,2) NOT NULL CHECK (amount > 0),
  balance_after DECIMAL(12,2) NOT NULL CHECK (balance_after >= 0),
  note VARCHAR(160) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT clock_timestamp(),
  CHECK (created_at IS NOT NULL OR kind = 'opening')
);

-- Legacy balances have no known deposit or completion date.
INSERT INTO goal_movements (goal_id, kind, amount, balance_after, created_at)
SELECT id, 'opening', current_amount, current_amount, NULL FROM goals WHERE current_amount > 0;

CREATE INDEX idx_goal_movements_history ON goal_movements (goal_id, id DESC);
