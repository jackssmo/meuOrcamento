SET LOCAL lock_timeout = '3s';

CREATE TABLE import_batches (
  id UUID PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  filename VARCHAR(255) NOT NULL,
  imported INTEGER NOT NULL CHECK (imported > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  undone_at TIMESTAMPTZ,
  UNIQUE (user_id, id)
);

ALTER TABLE transactions
  ADD COLUMN import_batch UUID,
  ADD COLUMN import_reference VARCHAR(180),
  ADD CONSTRAINT fk_transactions_batch FOREIGN KEY (user_id, import_batch) REFERENCES import_batches(user_id, id);

CREATE INDEX idx_transactions_batch ON transactions (user_id, import_batch) WHERE import_batch IS NOT NULL;
CREATE INDEX idx_transactions_reference ON transactions (user_id, import_reference) WHERE import_reference IS NOT NULL;

CREATE TABLE category_rules (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pattern VARCHAR(120) NOT NULL,
  kind VARCHAR(10) NOT NULL CHECK (kind IN ('income','expense','both')),
  category VARCHAR(80) NOT NULL,
  UNIQUE (user_id, pattern, kind)
);

CREATE TABLE saved_filters (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(80) NOT NULL,
  filters JSONB NOT NULL,
  UNIQUE (user_id, name)
);

CREATE TABLE notification_reads (
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  notice TEXT NOT NULL,
  read_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, notice)
);
