import { Router, Request, Response } from 'express';
import { pool } from './db';
import { redlock } from './redis';
import { idempotencyMiddleware } from './middleware/idempotency';

export const router = Router();

type AccountType = 'user' | 'merchant';

router.post('/accounts', async (req: Request, res: Response) => {
  try {
    const { name, type } = req.body as { name?: string; type?: AccountType };

    if (!name || (type !== 'user' && type !== 'merchant')) {
      res.status(400).json({ error: 'Invalid name or type' });
      return;
    }

    const result = await pool.query(
      'INSERT INTO accounts (name, type) VALUES ($1, $2) RETURNING id, name, type, created_at',
      [name, type]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('[Routes] create account error:', err);
    res.status(500).json({ error: 'Failed to create account' });
  }
});

router.get('/accounts', async (_req: Request, res: Response) => {
  try {
    const result = await pool.query(
      'SELECT id, name, type, created_at FROM accounts ORDER BY id'
    );
    res.json(result.rows);
  } catch (err) {
    console.error('[Routes] list accounts error:', err);
    res.status(500).json({ error: 'Failed to list accounts' });
  }
});

router.get('/accounts/:id/balance', async (req: Request, res: Response) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      'SELECT COALESCE(SUM(amount_cents), 0) AS balance_cents FROM ledger_entries WHERE account_id = $1',
      [id]
    );
    res.json({ accountId: Number(id), balance_cents: Number(result.rows[0]?.balance_cents ?? 0) });
  } catch (err) {
    console.error('[Routes] get balance error:', err);
    res.status(500).json({ error: 'Failed to get balance' });
  }
});

router.get('/accounts/:id/payments', async (req: Request, res: Response) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      `SELECT p.*,
              a_from.name AS from_name,
              a_to.name   AS to_name
       FROM payments p
       JOIN accounts a_from ON p.from_account_id = a_from.id
       JOIN accounts a_to   ON p.to_account_id   = a_to.id
       WHERE p.from_account_id = $1 OR p.to_account_id = $1
       ORDER BY p.created_at DESC`,
      [id]
    );
    res.json(result.rows);
  } catch (err) {
    console.error('[Routes] get payments error:', err);
    res.status(500).json({ error: 'Failed to get payments' });
  }
});

router.post('/payments', idempotencyMiddleware, async (req: Request, res: Response) => {
  const { fromAccountId, toAccountId, amountCents, currency, idempotencyKey } = req.body as {
    fromAccountId?: number;
    toAccountId?: number;
    amountCents?: number;
    currency?: string;
    idempotencyKey?: string;
  };

  if (!fromAccountId || !toAccountId || !amountCents || amountCents <= 0) {
    res.status(400).json({ error: 'Invalid payment data' });
    return;
  }
  if (fromAccountId === toAccountId) {
    res.status(400).json({ error: 'from and to accounts must differ' });
    return;
  }

  // Acquire a distributed lock on the sender to prevent concurrent overdrafts
  const lockKey = `locks:payment:sender:${fromAccountId}`;
  let lock;
  try {
    lock = await redlock.acquire([lockKey], 10_000);
  } catch {
    res.status(423).json({ error: 'Account is being processed, please retry shortly' });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // DB-level idempotency fallback for the body field
    if (idempotencyKey) {
      const existing = await client.query(
        'SELECT * FROM payments WHERE idempotency_key = $1',
        [idempotencyKey]
      );
      if ((existing.rowCount ?? 0) > 0) {
        await client.query('ROLLBACK');
        await lock.release();
        res.status(200).json(existing.rows[0]);
        return;
      }
    }

    // Verify both accounts exist
    const accounts = await client.query(
      'SELECT id FROM accounts WHERE id = ANY($1::int[])',
      [[fromAccountId, toAccountId]]
    );
    if ((accounts.rowCount ?? 0) !== 2) {
      await client.query('ROLLBACK');
      await lock.release();
      res.status(400).json({ error: 'One or both accounts not found' });
      return;
    }

    const paymentResult = await client.query(
      `INSERT INTO payments
         (from_account_id, to_account_id, amount_cents, currency, idempotency_key)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [fromAccountId, toAccountId, amountCents, currency ?? 'USD', idempotencyKey ?? null]
    );

    const payment = paymentResult.rows[0];

    // Double-entry: debit sender (negative), credit receiver (positive)
    await client.query(
      `INSERT INTO ledger_entries (payment_id, account_id, amount_cents)
       VALUES ($1, $2, $3), ($1, $4, $5)`,
      [payment.id, fromAccountId, -amountCents, toAccountId, amountCents]
    );

    await client.query('COMMIT');
    await lock.release();

    res.status(201).json(payment);
  } catch (err) {
    await client.query('ROLLBACK');
    await lock.release().catch((e: Error) => console.error('[Routes] lock release error:', e));
    console.error('[Routes] payment transaction error:', err);
    res.status(500).json({ error: 'Failed to create payment' });
  } finally {
    client.release();
  }
});
