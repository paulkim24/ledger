import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import cookieParser from 'cookie-parser';
import { router } from './routes';
import { authRouter } from './authRoutes';
import { requireAuth } from './middleware/auth';

dotenv.config();

const app = express();

const allowedOrigins = (process.env.FRONTEND_URL ?? 'http://localhost:5173').split(',');

app.use(
  cors({
    origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`CORS policy: origin '${origin}' not allowed`));
      }
    },
    credentials: true,
  })
);

app.use(express.json());
app.use(cookieParser());

// Public: auth routes — no session required
app.use('/api/auth', authRouter);

// Protected: all ledger, account, and payment routes require a valid session
app.use('/api', requireAuth, router);

const PORT = Number(process.env.PORT ?? 4000);
app.listen(PORT, () => {
  console.log(`Ledger backend running on port ${PORT}`);
});
