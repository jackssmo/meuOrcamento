SET LOCAL lock_timeout = '3s';

-- The opening balance is calculated from expenses, never copied into amount.
ALTER TABLE budgets ADD COLUMN rollover boolean NOT NULL DEFAULT false;
