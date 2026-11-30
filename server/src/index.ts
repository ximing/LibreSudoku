import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readConfig } from './config.js';
import { createPool } from './db/pool.js';
import { migrate } from './db/migrate.js';
import { buildApp } from './app.js';

const config = readConfig();
const pool = createPool(config.DATABASE_URL);
try {
  if (config.AUTO_MIGRATE === 'true') await migrate(pool);
  const webRoot = fileURLToPath(new URL('../public/', import.meta.url));
  const app = await buildApp(pool, config.JWT_SECRET, { ...(existsSync(webRoot) ? { webRoot } : {}), logger: true, corsOrigins: config.CORS_ORIGINS.split(',').map(s => s.trim()).filter(Boolean) });
  app.addHook('onClose', async () => { await pool.end(); });
  for (const signal of ['SIGINT','SIGTERM'] as const) process.once(signal, () => { void app.close().catch(() => { process.exitCode = 1; }); });
  await app.listen({ host: config.HOST, port: config.PORT });
} catch {
  console.error('Server startup failed; check configuration, database connectivity, migrations, and port availability');
  await pool.end();
  process.exitCode = 1;
}
