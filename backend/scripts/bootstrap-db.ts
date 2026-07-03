import EmbeddedPostgres from 'embedded-postgres';
import fs from 'fs';
import path from 'path';
import { Client } from 'pg';

const DB_DIR = path.join(__dirname, '..', '.data', 'postgres');
const SCHEMA_PATH = path.join(__dirname, '..', 'schema.sql');
const PORT = 5434;
const USER = 'postgres';
const PASSWORD = 'pass';
const DATABASE = 'ledger';

async function main(): Promise<void> {
  const pg = new EmbeddedPostgres({
    databaseDir: DB_DIR,
    user: USER,
    password: PASSWORD,
    port: PORT,
    persistent: true,
  });

  console.log('[bootstrap-db] Initialising embedded Postgres cluster...');
  await pg.initialise();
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

  const schema = fs.readFileSync(SCHEMA_PATH, 'utf8');
  await client.query(schema);
  console.log('[bootstrap-db] Schema applied');

  await client.end();
  await pg.stop();

  console.log(`[bootstrap-db] Ready. DATABASE_URL=postgresql://${USER}:${PASSWORD}@127.0.0.1:${PORT}/${DATABASE}`);
}

main().catch((err) => {
  console.error('[bootstrap-db] Failed:', err);
  process.exit(1);
});
