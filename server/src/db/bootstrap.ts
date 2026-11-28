// Administrative initialization only; the API never uses administrator credentials.
import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { chmod, readFile, writeFile } from 'node:fs/promises';
import pg from 'pg';
import dotenv from 'dotenv';
import { createPool } from './pool.js';
import { migrate } from './migrate.js';

const password = process.env.POSTGRES_ADMIN_PASSWORD;
if (!password) throw new Error('Provide POSTGRES_ADMIN_PASSWORD for initialization only');
const existing = await readFile('.env', 'utf8').catch(() => '');
const local = dotenv.parse(existing);
const previousURL = local.DATABASE_URL ? new URL(local.DATABASE_URL) : undefined;
const appPassword = previousURL?.username === 'libresudoku_app' && /^[A-Za-z0-9]{32,}$/.test(previousURL.password)
  ? previousURL.password : randomBytes(32).toString('hex');
const jwtSecret = local.JWT_SECRET && /^[a-f0-9]{64}$/.test(local.JWT_SECRET) ? local.JWT_SECRET : randomBytes(32).toString('hex');
const host = process.env.POSTGRES_HOST ?? '222.128.65.91';
const port = Number(process.env.POSTGRES_PORT ?? '25432');
// Persist first, so an interrupted bootstrap can safely repeat the same password.
await writeFile('.env', `DATABASE_URL=postgres://libresudoku_app:${appPassword}@${host}:${port}/libresudoku?sslmode=disable\nJWT_SECRET=${jwtSecret}\nPORT=3020\nAUTO_MIGRATE=true\n`, { mode: 0o600 });
await chmod('.env', 0o600);
const admin = new pg.Client({ host, port, user: 'postgres', password, database: 'postgres', connectionTimeoutMillis: 8_000 });
const literal = (v: string) => `'${v.replaceAll("'", "''")}'`;
let target: pg.Client | undefined;
let app: pg.Pool | undefined;
try {
  await admin.connect();
  // A session-level lock covers the non-transactional CREATE DATABASE operation.
  await admin.query('SELECT pg_advisory_lock(723503918620)');
  const role = await admin.query("SELECT 1 FROM pg_roles WHERE rolname='libresudoku_app'");
  if (!role.rowCount) await admin.query('CREATE ROLE libresudoku_app LOGIN');
  await admin.query(`ALTER ROLE libresudoku_app WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD ${literal(appPassword)}`);
  const db = await admin.query("SELECT 1 FROM pg_database WHERE datname='libresudoku'");
  if (!db.rowCount) await admin.query('CREATE DATABASE libresudoku');
  await admin.query('REVOKE ALL ON DATABASE libresudoku FROM PUBLIC');
  await admin.query('GRANT CONNECT ON DATABASE libresudoku TO libresudoku_app');
  target = new pg.Client({ host, port, user: 'postgres', password, database: 'libresudoku', connectionTimeoutMillis: 8_000 });
  await target.connect();
  await target.query(`REVOKE CREATE ON SCHEMA public FROM PUBLIC;
    GRANT USAGE, CREATE ON SCHEMA public TO libresudoku_app;
    GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO libresudoku_app;
    GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO libresudoku_app;
    ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL PRIVILEGES ON TABLES TO libresudoku_app;
    ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL PRIVILEGES ON SEQUENCES TO libresudoku_app;
    ALTER DEFAULT PRIVILEGES FOR ROLE libresudoku_app IN SCHEMA public GRANT ALL PRIVILEGES ON TABLES TO libresudoku_app;
    ALTER DEFAULT PRIVILEGES FOR ROLE libresudoku_app IN SCHEMA public GRANT ALL PRIVILEGES ON SEQUENCES TO libresudoku_app;`);
  app = createPool(`postgres://libresudoku_app:${appPassword}@${host}:${port}/libresudoku?sslmode=disable`);
  await migrate(app);
  const identity = await app.query(`SELECT current_user, current_database(), rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls FROM pg_roles WHERE rolname=current_user`);
  const tables = await app.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename");
  console.log(JSON.stringify({ identity: identity.rows[0], tables: tables.rows.map(r => r.tablename), env: '.env (mode 0600; credentials omitted)' }, null, 2));
} catch (error) {
  const e = error as { code?: string; message?: string };
  if (e.message?.includes('no pg_hba.conf entry')) console.error(e.message);
  else console.error(`Bootstrap failed (${e.code ?? 'connection/configuration error'}); credentials omitted`);
  process.exitCode = 1;
} finally {
  await app?.end(); await target?.end().catch(() => undefined); await admin.end().catch(() => undefined);
}
