import 'dotenv/config';
import { z } from 'zod';

const configSchema = z.object({
  DATABASE_URL: z.string().url(),
  JWT_SECRET: z.string().min(32).refine(v => !v.includes('REPLACE'), 'Replace the example secret'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3020),
  HOST: z.string().default('0.0.0.0'),
  AUTO_MIGRATE: z.enum(['true', 'false']).default('true'),
  CORS_ORIGINS: z.string().default(''),
  WEB_ORIGIN: z.string().optional(),
  OIDC_ISSUER: z.string().optional(),
  OIDC_CLIENT_ID: z.string().optional(),
  OIDC_CLIENT_SECRET: z.string().optional(),
  OIDC_REDIRECT_URI: z.string().optional(),
  OIDC_AUDIENCE: z.string().optional(),
  OIDC_SCOPES: z.string().optional(),
  OIDC_ADMIN_USER: z.string().optional(),
  OIDC_ADMIN_PASSWORD: z.string().optional(),
});

export function readConfig(env: NodeJS.ProcessEnv = process.env) {
  const result = configSchema.safeParse(env);
  if (!result.success) {
    // Do not include the provided values: DATABASE_URL and JWT_SECRET are secrets.
    throw new Error(`Invalid configuration: ${result.error.issues.map(i => i.path.join('.')).join(', ')}`);
  }
  return result.data;
}
