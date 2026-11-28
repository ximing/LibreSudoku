import 'dotenv/config';
import { z } from 'zod';

const configSchema = z.object({
  DATABASE_URL: z.string().url(),
  JWT_SECRET: z.string().min(32).refine(v => !v.includes('REPLACE'), 'Replace the example secret'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3020),
  HOST: z.string().default('0.0.0.0'),
  AUTO_MIGRATE: z.enum(['true', 'false']).default('true'),
  CORS_ORIGINS: z.string().default(''),
});

export function readConfig(env: NodeJS.ProcessEnv = process.env) {
  const result = configSchema.safeParse(env);
  if (!result.success) {
    // Do not include the provided values: DATABASE_URL and JWT_SECRET are secrets.
    throw new Error(`Invalid configuration: ${result.error.issues.map(i => i.path.join('.')).join(', ')}`);
  }
  return result.data;
}
