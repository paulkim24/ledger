const EmbeddedPostgres = require('embedded-postgres');
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

const DB_DIR = path.join(__dirname, '..', '.data', 'postgres');
const SCHEMA_PATH = path.join(__dirname, '..', 'schema.sql');
const PORT = 5434;
const USER = 'postgres';
const PASSWORD = 'pass';
const DATABASE = 'ledger';

async function main() {
  const pg = new EmbeddedPostgres.default
    ? new EmbeddedPostgres.default({
        databaseDir: DB_DIR,
        user: USER,
        password: PASSWORD,
        port: PORT,
        persistent: true,
      })
    : new EmbeddedPostgres({
        databaseDir: DB_DIR,
        user: USER,
        password: PASSWORD,
        port: PORT,
        persistent: true,
      });

  const isInitialized = fs.existsSync(path.join(DB_DIR, 'PG_VERSION'));
  if (isInitialized) {
    console.log('[bootstrap-db] Starting existing Postgres cluster...');
  } else {
    console.log('[bootstrap-db] Initialising embedded Postgres cluster...');
    await pg.initialise();
  }
  await pg.start();
  console.log(`[bootstrap-db] Postgres running on port ${PORT}`);

  const admin = pg.getPgClient();
  await admin.connect();

  const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [DATABASE]);
  if ((exists.rowCount ?? 0) === 0) {
    await pg.createDatabase(DATABASE);
    console.log(`[bootstrap-db] Created database "${DATABASE}"`);
  }
  await admin.end();

  const client = new Client({
    host: '127.0.0.1',
    port: PORT,
    user: USER,
    password: PASSWORD,
    database: DATABASE,
  });
  await client.connect();
  await client.query(fs.readFileSync(SCHEMA_PATH, 'utf8'));
  console.log('[bootstrap-db] Schema applied');
  await client.end();

  console.log(`[bootstrap-db] DATABASE_URL=postgresql://${USER}:${PASSWORD}@127.0.0.1:${PORT}/${DATABASE}`);
  console.log('[bootstrap-db] Leaving Postgres running. Press Ctrl+C to stop.');

  process.on('SIGINT', async () => {
    await pg.stop();
    process.exit(0);
  });
  process.on('SIGTERM', async () => {
    await pg.stop();
    process.exit(0);
  });
}

main().catch(async (err) => {
  console.error('[bootstrap-db] Failed:', err);
  process.exit(1);
});
