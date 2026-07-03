import Redis from 'ioredis';
import Redlock from 'redlock';
import dotenv from 'dotenv';

dotenv.config();

export const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379', {
  maxRetriesPerRequest: 3,
  enableOfflineQueue: false,
});

redis.on('error', (err: Error) => {
  console.error('[Redis] connection error:', err.message);
});

export const redlock = new Redlock([redis], {
  driftFactor: 0.01,
  retryCount: 10,
  retryDelay: 200,
  retryJitter: 50,
});
