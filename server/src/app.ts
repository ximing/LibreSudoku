import fastifyStatic from '@fastify/static';
import Fastify, { LogController } from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { ZodError } from 'zod';
import type pg from 'pg';
import { ApiError, Auth } from './auth.js';
import { syncRoutes } from './sync.js';
import { scoreRoutes } from './scores.js';
import { oidcRequestSerializer, oidcRoutes } from './auth/oidc.routes.js';
import type { OidcEnv } from './auth/oidc-logic.js';
import type { FastifyServerOptions } from 'fastify';

export async function buildApp(pool: pg.Pool, secret: string, options: { logger?: FastifyServerOptions['logger']; corsOrigins?: string[]; rateLimit?: boolean; oidcEnv?: OidcEnv; oidcFetch?: typeof fetch; webRoot?: string } = {}) {
  const logger = options.logger ? { ...(typeof options.logger === 'object' ? options.logger : {}), serializers: { req:oidcRequestSerializer } } : false;
  const app = Fastify({ logger, bodyLimit: 32*1024, requestTimeout: 20_000, connectionTimeout: 30_000,
    keepAliveTimeout: 60_000, logController: new LogController({ disableRequestLogging: true }), trustProxy: false,
    ajv: { customOptions: { removeAdditional: false } } });
  // Native Android needs no CORS. Browser clients must be explicitly allowed.
  await app.register(cors, { origin: options.corsOrigins?.length ? options.corsOrigins : false, methods: ['GET','POST','PUT','PATCH','OPTIONS'], allowedHeaders: ['Authorization','Content-Type'] });
  await app.register(rateLimit, { global: true, max: 30, timeWindow: '1 minute', cache: 4096,
    allowList: request => options.rateLimit === false || (!request.url.startsWith('/api/v1/auth/') && !request.url.startsWith('/api/auth/oidc/')),
    errorResponseBuilder: () => new ApiError(429, 'rate_limited', 'Too many authentication attempts; try again shortly') });
  app.addHook('onRequest', async (request, reply) => {
    reply.header('Cache-Control', 'no-store').header('X-Content-Type-Options', 'nosniff');
  });
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ApiError) return reply.code(error.status).send({ error: error.code, message: error.message, ...error.details });
    if (error instanceof ZodError) return reply.code(400).send({ error: 'invalid_request', message: error.issues.map(i => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ') });
    const e = error as { code?: string; statusCode?: number };
    if (e.code === '23505') return reply.code(409).send({ error: 'username_taken', message: 'Username is already taken' });
    if (e.statusCode === 413) return reply.code(413).send({ error: 'payload_too_large', message: 'Request payload is too large' });
    if (e.statusCode && e.statusCode >= 400 && e.statusCode < 500) return reply.code(e.statusCode).send({ error: 'invalid_request', message: 'Invalid request or unsupported content type' });
    // Database errors may contain SQL arguments or secrets: never log raw errors.
    app.log.error({ code: e.code ?? 'internal_error' }, 'Request failed');
    return reply.code(500).send({ error: 'internal_error', message: 'Unable to complete the request' });
  });
  app.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: 'not_found', message: 'Endpoint not found' }));
  pool.on('error', () => app.log.error('Idle database connection error'));
  const health = async (_request: unknown, reply: { code: (n: number) => { send: (v: unknown) => unknown } }) => {
    try { await pool.query('SELECT 1'); return { status: 'ok' }; }
    catch { return reply.code(503).send({ error: 'unavailable', message: 'Database is unavailable' }); }
  };
  app.get('/health', health);
  app.get('/healthz', health);
  const auth = new Auth(pool, secret);
  await auth.routes(app);
  oidcRoutes(app, pool, auth, options.oidcEnv ?? process.env, options.oidcFetch);
  syncRoutes(app, pool, auth);
  scoreRoutes(app, pool, auth);
  if (options.webRoot) {
    const root = options.webRoot;
    await app.register(async web => {
      web.addHook('onSend', async (request, reply, payload) => {
        if (reply.statusCode === 200 || reply.statusCode === 304) {
          reply.header('Cache-Control', request.url.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
          reply.header('Referrer-Policy', 'no-referrer');
        }
        return payload;
      });
      await web.register(fastifyStatic, { root, dotfiles: 'deny', index: ['index.html'], cacheControl: false });
    });
  }
  return app;
}
