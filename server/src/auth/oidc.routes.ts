import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { z } from 'zod';
import { ApiError, Auth } from '../auth.js';
import { handoffPage, redactOidcUrl, resolveOidcConfig } from './oidc-logic.js';
import type { OidcEnv } from './oidc-logic.js';
import { OidcService } from './oidc.service.js';

export function oidcRequestSerializer(request: { method?: string; url?: string }) {
  return { method:request.method ?? '', url:redactOidcUrl(request.url ?? '') };
}
const deviceName = z.string().trim().max(128).refine(v => !v.includes('\0')).optional();
const mobileStart = z.object({ mode:z.enum(['login','bind']).default('login'), appChallenge:z.string().regex(/^[A-Za-z0-9_-]{43,128}$/), deviceName }).strict();
const mobileExchange = z.object({ ticket:z.string().regex(/^[A-Za-z0-9_-]{43}$/), appVerifier:z.string().regex(/^[A-Za-z0-9._~-]{32,128}$/), deviceName }).strict();

export function oidcRoutes(app: FastifyInstance, pool: pg.Pool, auth: Auth, env: OidcEnv, fetcher?: typeof fetch) {
  const resolved = resolveOidcConfig(env);
  if (!resolved.enabled && resolved.missing.length) app.log.warn({ oidc:'disabled', missing:resolved.missing }, 'OIDC configuration is incomplete or invalid');
  const service = resolved.enabled ? new OidcService(pool, auth, resolved.config, fetcher) : null;
  const enabled = () => {
    if (!service) throw new ApiError(503, 'oidc_disabled', 'OIDC is not configured');
    return service;
  };
  app.get('/api/auth/oidc/status', async () => ({ enabled:service !== null, webEnabled:service !== null }));
  app.get('/api/auth/oidc/start', async (_request, reply) => {
    if (!service) return reply.redirect('/');
    try { return reply.redirect(await service.start('login',null,null,'')); }
    catch { return reply.redirect(`${service.config.webOrigin}/?oidc_error=OIDC_UNAVAILABLE`); }
  });
  app.post('/api/auth/oidc/mobile/start', async request => {
    const s = enabled();
    const body = mobileStart.parse(request.body);
    await auth.authenticate(request, body.mode !== 'bind');
    const userId = body.mode === 'bind' ? auth.id(request) : null;
    return { authorizeUrl:await s.start(body.mode,userId,body.appChallenge,body.deviceName ?? '') };
  });
  app.post('/api/auth/oidc/web/start', async request => {
    const s = enabled();
    const body = mobileStart.extend({ origin:z.string() }).parse(request.body);
    if (body.origin !== s.config.webOrigin) throw new ApiError(400, 'OIDC_ORIGIN', 'Open the configured web origin to sign in');
    await auth.authenticate(request, body.mode !== 'bind');
    return { authorizeUrl:await s.start(body.mode,body.mode === 'bind' ? auth.id(request) : null,body.appChallenge,body.deviceName ?? '',true) };
  });
  app.post('/api/auth/oidc/web/exchange', async request => {
    const s = enabled(), body = mobileExchange.parse(request.body);
    return s.exchange(body.ticket,body.appVerifier,body.deviceName);
  });
  app.get('/api/auth/oidc/callback', async (request, reply) => {
    if (!service) return reply.redirect('/');
    reply.header('Cache-Control','no-store').header('Referrer-Policy','no-referrer');
    let tx: Awaited<ReturnType<OidcService['consumeState']>> | undefined;
    try {
      const query = request.query as Record<string, unknown>;
      tx = await service.consumeState(query.state);
      const result = await service.complete(tx, query.code, query.error);
      if (tx.browser && 'ticket' in result) return reply.redirect(`${service.config.webOrigin}/#${new URLSearchParams({ oidc_ticket:result.ticket, oidc_state:tx.state })}`);
      if ('browser' in result) return reply.redirect(`${service.config.webOrigin}/`);
      return reply.type('text/html; charset=utf-8').header('Referrer-Policy','no-referrer').header('Content-Security-Policy', "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'").send(handoffPage(tx.mode,result));
    } catch (error) {
      const code = error instanceof ApiError && /^OIDC_[A-Z_]+$/.test(error.code) ? error.code : 'OIDC_UNAVAILABLE';
      // Never log token/provider messages, request URLs, state, codes or tickets.
      request.log.info({ oidcError:code }, 'OIDC sign-in did not complete');
      if (tx?.browser) return reply.redirect(`${service.config.webOrigin}/#${new URLSearchParams({ oidc_error:code, oidc_state:tx.state })}`);
      if (tx && !tx.app_challenge) return reply.redirect(`${service.config.webOrigin}/?oidc_error=${code}`);
      return reply.type('text/html; charset=utf-8').header('Referrer-Policy','no-referrer').header('Content-Security-Policy', "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'").send(handoffPage(tx?.mode ?? 'login',{ error:code }));
    }
  });
  app.post('/api/auth/oidc/mobile/exchange', async request => {
    const s = enabled(), body = mobileExchange.parse(request.body);
    return s.exchange(body.ticket,body.appVerifier,body.deviceName);
  });
}
