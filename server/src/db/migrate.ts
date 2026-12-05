import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import type pg from 'pg';
import { createPool, transaction } from './pool.js';
import { readConfig } from '../config.js';

export async function migrate(pool: pg.Pool) {
  // Same relative path from src/db and dist/db; migrations ship with the image.
  const schemas = await Promise.all(['001_init.sql', '002_oidc.sql', '003_web_oidc.sql', '004_user_email.sql'].map(name => readFile(new URL(`../../migrations/${name}`, import.meta.url), 'utf8')));
  await transaction(pool, async client => {
    await client.query('SELECT pg_advisory_xact_lock(723503918621)');
    for (const schema of schemas) await client.query(schema);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pool = createPool(readConfig().DATABASE_URL);
  try { await migrate(pool); console.log('Database migrations applied'); }
  catch { console.error('Migration failed; check database connectivity and runtime-role permissions'); process.exitCode = 1; }
  finally { await pool.end(); }
}
