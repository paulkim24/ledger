import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from './db';

export const authRouter = Router();

const BCRYPT_ROUNDS = 12;
const COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function signToken(userId: number): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is not configured');
  return jwt.sign({ userId }, secret, { expiresIn: '7d' });
}

function attachCookie(res: Response, token: string): void {
  res.cookie('token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: COOKIE_MAX_AGE_MS,
    path: '/',
  });
}

authRouter.post('/register', async (req: Request, res: Response) => {
  try {
    const { name, email, password, type } = req.body as {
      name?: string;
      email?: string;
      password?: string;
      type?: string;
    };

    if (!name || !email || !password || (type !== 'user' && type !== 'merchant')) {
      res.status(400).json({
        error: 'name, email, password, and type ("user" | "merchant") are required',
      });
      return;
    }

    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters' });
      return;
    }

    const existing = await pool.query('SELECT id FROM accounts WHERE email = $1', [
      email.toLowerCase(),
    ]);
    if ((existing.rowCount ?? 0) > 0) {
      res.status(409).json({ error: 'Email already registered' });
      return;
    }

    const password_hash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    const result = await pool.query(
      `INSERT INTO accounts (name, email, password_hash, type)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, email, type, created_at`,
      [name, email.toLowerCase(), password_hash, type]
    );

    const account = result.rows[0] as { id: number; name: string; email: string; type: string };
    const token = signToken(account.id);
    attachCookie(res, token);

    res.status(201).json({ id: account.id, name: account.name, email: account.email, type: account.type });
  } catch (err) {
    console.error('[Auth] register error:', err);
    res.status(500).json({ error: 'Registration failed' });
  }
});

authRouter.post('/login', async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body as { email?: string; password?: string };

    if (!email || !password) {
      res.status(400).json({ error: 'email and password are required' });
      return;
    }

    const result = await pool.query(
      'SELECT id, name, email, type, password_hash FROM accounts WHERE email = $1',
      [email.toLowerCase()]
    );

    const account = result.rows[0] as
      | { id: number; name: string; email: string; type: string; password_hash: string }
      | undefined;

    // Always hash-compare to prevent timing attacks even when account is not found
    const hashToCompare =
      account?.password_hash ?? '$2b$12$invalidhashplaceholderXXXXXXXXXXXXXXXXXXX';
    const valid = await bcrypt.compare(password, hashToCompare);

    if (!account || !valid) {
      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }

    const token = signToken(account.id);
    attachCookie(res, token);

    res.json({ id: account.id, name: account.name, email: account.email, type: account.type });
  } catch (err) {
    console.error('[Auth] login error:', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

authRouter.post('/logout', (_req: Request, res: Response) => {
  res.clearCookie('token', { httpOnly: true, sameSite: 'strict', path: '/' });
  res.json({ message: 'Logged out successfully' });
});

authRouter.get('/me', async (req: Request, res: Response) => {
  const token: string | undefined = req.cookies?.token;
  if (!token) {
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }

  try {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
      res.status(500).json({ error: 'Server misconfiguration' });
      return;
    }

    const payload = jwt.verify(token, secret) as { userId: number };
    const result = await pool.query(
      'SELECT id, name, email, type FROM accounts WHERE id = $1',
      [payload.userId]
    );

    if ((result.rowCount ?? 0) === 0) {
      res.clearCookie('token', { path: '/' });
      res.status(401).json({ error: 'Account not found' });
      return;
    }

    res.json(result.rows[0]);
  } catch {
    res.clearCookie('token', { path: '/' });
    res.status(401).json({ error: 'Invalid session' });
  }
});
