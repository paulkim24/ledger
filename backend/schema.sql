-- ============================================================
--  Ledger Schema
--  Apply once: psql -U postgres -d ledger -f schema.sql
-- ============================================================

CREATE TABLE IF NOT EXISTS accounts (
  id            SERIAL        PRIMARY KEY,
  name          TEXT          NOT NULL,
  email         TEXT          UNIQUE,
  password_hash TEXT,
  type          TEXT          NOT NULL CHECK (type IN ('user', 'merchant')),
  created_at    TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS payments (
  id               SERIAL        PRIMARY KEY,
  from_account_id  INT           NOT NULL REFERENCES accounts(id),
  to_account_id    INT           NOT NULL REFERENCES accounts(id),
  amount_cents     INT           NOT NULL CHECK (amount_cents > 0),
  currency         TEXT          NOT NULL DEFAULT 'USD',
  idempotency_key  TEXT          UNIQUE,
  status           TEXT          NOT NULL DEFAULT 'completed',
  created_at       TIMESTAMPTZ   NOT NULL DEFAULT now()
);

-- Composite index: optimizes historical payment lookups by sender and receiver
CREATE INDEX IF NOT EXISTS idx_payments_from_to
  ON payments (from_account_id, to_account_id);

CREATE TABLE IF NOT EXISTS ledger_entries (
  id           SERIAL        PRIMARY KEY,
  payment_id   INT           NOT NULL REFERENCES payments(id),
  account_id   INT           NOT NULL REFERENCES accounts(id),
  amount_cents INT           NOT NULL,
  created_at   TIMESTAMPTZ   NOT NULL DEFAULT now()
);

-- Composite index: optimizes the SUM(amount_cents) balance queries per account
CREATE INDEX IF NOT EXISTS idx_ledger_entries_account_amount
  ON ledger_entries (account_id, amount_cents);
