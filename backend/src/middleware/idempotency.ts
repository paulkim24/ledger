import { Request, Response, NextFunction } from 'express';
import { redis } from '../redis';

const TTL_SECONDS = 24 * 60 * 60;

interface CachedResponse {
  status: number;
  body: unknown;
}

export async function idempotencyMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const idempotencyKey = req.headers['idempotency-key'];

  if (!idempotencyKey || typeof idempotencyKey !== 'string') {
    next();
    return;
  }

  const cacheKey = `idempotency:${idempotencyKey}`;

  const cached = await redis.get(cacheKey).catch((err: Error) => {
    console.error('[Idempotency] Redis read error:', err.message);
    return null;
  });

  if (cached) {
    const { status, body } = JSON.parse(cached) as CachedResponse;
    res.status(status).json(body);
    return;
  }

  const originalJson = res.json.bind(res) as (body: unknown) => Response;
  res.json = (body: unknown): Response => {
    if (res.statusCode >= 200 && res.statusCode < 300) {
      const payload: CachedResponse = { status: res.statusCode, body };
      redis
        .setex(cacheKey, TTL_SECONDS, JSON.stringify(payload))
        .catch((err: Error) => console.error('[Idempotency] Redis write error:', err.message));
    }
    return originalJson(body);
  };

  next();
}
