CREATE TABLE IF NOT EXISTS cards (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_cards_user_name UNIQUE (user_id, name)
);

ALTER TABLE cards
  ADD COLUMN IF NOT EXISTS credit_limit DECIMAL(12,2) NOT NULL DEFAULT 0.00;

ALTER TABLE transactions
  ADD COLUMN IF NOT EXISTS card VARCHAR(120);

ALTER TABLE transactions
  ALTER COLUMN card TYPE VARCHAR(120) USING card::text;

INSERT INTO cards (user_id, name)
SELECT id, 'Nubank' FROM users
ON CONFLICT (user_id, name) DO NOTHING;

INSERT INTO cards (user_id, name)
SELECT id, 'Inter' FROM users
ON CONFLICT (user_id, name) DO NOTHING;

INSERT INTO cards (user_id, name)
SELECT id, 'Mercado Pago' FROM users
ON CONFLICT (user_id, name) DO NOTHING;

UPDATE transactions SET card = 'Nubank' WHERE card = 'nubank';
UPDATE transactions SET card = 'Inter' WHERE card = 'inter';
UPDATE transactions SET card = 'Mercado Pago' WHERE card = 'mercado_pago';
