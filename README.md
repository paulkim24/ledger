# Ledger

Ledger is a secure payment and double-entry ledger demo. It tracks accounts, records payments between them, and keeps balances in sync using debit/credit ledger entries.

## Features

- **Authentication** — Register and sign in with email/password. Sessions use HTTP-only JWT cookies (`SameSite=Strict`).
- **Accounts & balances** — Create user and merchant accounts; balances are computed from ledger entries.
- **Payments** — Transfer funds between accounts with double-entry bookkeeping.
- **Distributed locking** — Redis + Redlock prevents concurrent overdrafts on the same sender account.
- **Idempotency** — `Idempotency-Key` header caches successful payment responses in Redis for 24 hours.
- **Web UI** — Login/register flow, account list, balance view, and payment history.

## Tech Stack

| Layer | Technology |
|-------|------------|
| Backend | Node.js, TypeScript, Express 5 |
| Database | PostgreSQL (`pg` driver, raw SQL) |
| Cache / locks | Redis, ioredis, Redlock |
| Auth | bcryptjs, jsonwebtoken, cookie-parser |
| Frontend | React 19, TypeScript, Vite |

## Project Structure

```text
.
├── backend
│   ├── src
│   │   ├── index.ts              # Express server, CORS, route mounting
│   │   ├── db.ts                 # PostgreSQL connection pool
│   │   ├── redis.ts              # Redis client + Redlock
│   │   ├── routes.ts             # Protected account/payment routes
│   │   ├── authRoutes.ts         # /auth/register, /login, /logout, /me
│   │   └── middleware
│   │       ├── auth.ts           # JWT cookie authentication
│   │       └── idempotency.ts    # Redis idempotency guard
│   ├── scripts
│   │   ├── start-embedded-postgres.js  # Local dev Postgres bootstrap
│   │   └── smoke-test.js               # End-to-end API smoke test
│   ├── schema.sql
│   ├── .env.example
│   └── package.json
└── frontend
    ├── src
    │   ├── App.tsx               # Dashboard (auth-gated)
    │   ├── AuthView.tsx          # Login / register UI
    │   ├── api.ts                # API client (credentials: include)
    │   └── main.tsx
    ├── .env.example
    └── package.json
```

## Prerequisites

- Node.js (LTS)
- PostgreSQL (local install, Docker, or embedded — see below)
- Redis (local install or portable binary)

## Setup

### 1. Install dependencies

```bash
cd backend && npm install
cd ../frontend && npm install
```

### 2. Configure environment

Copy the example env files and adjust as needed:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

**Backend** (`backend/.env`):

```text
DATABASE_URL=postgresql://postgres:pass@127.0.0.1:5434/ledger
PORT=4000
REDIS_URL=redis://127.0.0.1:6379
JWT_SECRET=change-me-to-a-long-random-secret
FRONTEND_URL=http://localhost:5173
NODE_ENV=development
```

**Frontend** (`frontend/.env`):

```text
VITE_API_URL=http://localhost:4000/api
```

### 3. Database

**Option A — Embedded Postgres (no Docker required)**

```bash
cd backend
node scripts/start-embedded-postgres.js
```

This starts Postgres on port **5434**, creates the `ledger` database, and applies `schema.sql`. Leave the process running.

**Option B — Docker**

```bash
docker run --name ledger-postgres -e POSTGRES_PASSWORD=postgres -p 5432:5432 -d postgres
docker exec -it ledger-postgres psql -U postgres -c "CREATE DATABASE ledger;"
```

Then apply the schema:

```bash
# Linux / macOS
psql -U postgres -d ledger -f backend/schema.sql

# Windows (PowerShell)
Get-Content backend\schema.sql | psql -U postgres -d ledger
```

Update `DATABASE_URL` in `backend/.env` to match your Postgres host and port.

### 4. Redis

Start a Redis server on port 6379. On Windows you can use the [Redis on Windows](https://github.com/microsoftarchive/redis/releases) release or install via winget:

```bash
winget install Redis.Redis
```

## Running the App

Start services in separate terminals:

```bash
# Terminal 1 — Postgres (if using embedded)
cd backend && node scripts/start-embedded-postgres.js

# Terminal 2 — Redis (if not already running as a service)
redis-server

# Terminal 3 — Backend API
cd backend && npm run dev

# Terminal 4 — Frontend
cd frontend && npm run dev
```

| Service | URL |
|---------|-----|
| Frontend | http://localhost:5173 |
| Backend API | http://localhost:4000/api |

Register a new account from the UI, or run the smoke test:

```bash
cd backend && node scripts/smoke-test.js
```

## API Reference

### Public (no auth required)

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/auth/register` | `{ name, email, password, type }` — type: `"user"` or `"merchant"` |
| `POST` | `/api/auth/login` | `{ email, password }` |
| `POST` | `/api/auth/logout` | Clears session cookie |
| `GET` | `/api/auth/me` | Returns current user profile |

### Protected (requires session cookie)

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/accounts` | List all accounts |
| `POST` | `/api/accounts` | `{ name, type }` — create account |
| `GET` | `/api/accounts/:id/balance` | Account balance in cents |
| `GET` | `/api/accounts/:id/payments` | Payment history for account |
| `POST` | `/api/payments` | `{ fromAccountId, toAccountId, amountCents, currency?, idempotencyKey? }` |

Send `Idempotency-Key` as a request header on `POST /api/payments` for Redis-backed deduplication.

## Database Schema

- **accounts** — `id`, `name`, `email`, `password_hash`, `type` (`user` | `merchant`)
- **payments** — transfer records with optional `idempotency_key`
- **ledger_entries** — double-entry lines (negative = debit, positive = credit)

Composite indexes on `payments(from_account_id, to_account_id)` and `ledger_entries(account_id, amount_cents)` optimize lookups at scale.

## Development Notes

- Payment processing acquires a Redlock distributed lock on the sender account before the DB transaction commits.
- Auth cookies are `httpOnly`, `SameSite=Strict`, and `secure` in production (`NODE_ENV=production`).
- The frontend sends `credentials: 'include'` on every API call so cookies flow cross-origin during local dev.
- `backend/scripts/smoke-test.js` exercises the full auth → account → payment → balance flow.

## Scripts

| Command | Location | Purpose |
|---------|----------|---------|
| `npm run dev` | `backend/` | Start API with hot reload |
| `npm run build` | `backend/` | Compile TypeScript to `dist/` |
| `npm run dev` | `frontend/` | Start Vite dev server |
| `node scripts/start-embedded-postgres.js` | `backend/` | Bootstrap local Postgres |
| `node scripts/smoke-test.js` | `backend/` | Run API smoke tests |
