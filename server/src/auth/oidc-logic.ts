import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const required = ['OIDC_ISSUER', 'OIDC_CLIENT_ID', 'OIDC_CLIENT_SECRET', 'OIDC_REDIRECT_URI', 'OIDC_AUDIENCE'] as const;
export type OidcEnv = Partial<Record<(typeof required)[number] | 'OIDC_SCOPES' | 'WEB_ORIGIN' | 'NODE_ENV', string | undefined>>;
export type OidcConfig = { issuer: string; clientId: string; clientSecret: string; redirectUri: string; audience: string; scopes: string; webOrigin: string };
export type OidcResolution = { enabled: true; config: OidcConfig } | { enabled: false; missing: string[] };

function absoluteUrl(raw: string, allowLocalHttp: boolean): URL | null {
  try {
    const u = new URL(raw);
    const localHttp = allowLocalHttp && u.protocol === 'http:' && u.hostname === 'localhost';
    return (u.protocol === 'https:' || localHttp) && !u.username && !u.password && !u.hash && !u.search ? u : null;
  } catch { return null; }
}
function httpsUrl(raw: string): URL | null {
  return absoluteUrl(raw, false);
}

/** Fail closed without ever returning configuration values in validation errors. */
export function resolveOidcConfig(env: OidcEnv): OidcResolution {
  const missing: string[] = required.filter(k => !env[k]?.trim());
  if (missing.length === required.length) return { enabled: false, missing: [] };
  if (missing.length) return { enabled: false, missing };
  const localHttp = env.NODE_ENV !== 'production';
  const issuer = httpsUrl(env.OIDC_ISSUER!.trim().replace(/\/+$/, ''));
  const redirect = absoluteUrl(env.OIDC_REDIRECT_URI!.trim(), localHttp);
  const origin = absoluteUrl(env.WEB_ORIGIN?.trim() || 'https://shudu.aimo.plus', localHttp);
  const problems: string[] = [];
  if (!issuer) problems.push('OIDC_ISSUER');
  if (!origin || origin.pathname !== '/') problems.push('WEB_ORIGIN');
  if (!redirect || !origin || redirect.origin !== origin.origin || redirect.pathname !== '/api/auth/oidc/callback') problems.push('OIDC_REDIRECT_URI');
  if (env.OIDC_CLIENT_SECRET!.trim().length < 16) problems.push('OIDC_CLIENT_SECRET');
  for (const k of ['OIDC_CLIENT_ID', 'OIDC_AUDIENCE'] as const) {
    if (!/^[\w.:-]{1,256}$/.test(env[k]!)) problems.push(k);
  }
  const scopes = (env.OIDC_SCOPES?.trim() || 'openid profile email').split(/\s+/);
  if (!['openid','profile','email'].every(s => scopes.includes(s)) || scopes.includes('offline_access') || scopes.some(s => !/^[\w:.-]+$/.test(s))) problems.push('OIDC_SCOPES');
  if (problems.length || !issuer || !redirect || !origin) return { enabled: false, missing: problems };
  return { enabled: true, config: { issuer: issuer.toString().replace(/\/$/, ''), clientId: env.OIDC_CLIENT_ID!, clientSecret: env.OIDC_CLIENT_SECRET!, redirectUri: redirect.toString(), audience: env.OIDC_AUDIENCE!, scopes: scopes.join(' '), webOrigin: origin.origin } };
}

export const randomOidcToken = () => randomBytes(32).toString('base64url');
export const codeChallengeS256 = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');
export function constantTimeEqual(expected: string, actual: unknown): boolean {
  if (typeof actual !== 'string') return false;
  const a = Buffer.from(expected), b = Buffer.from(actual);
  return a.length === b.length && timingSafeEqual(a, b);
}
export function endpointAllowed(endpoint: unknown, issuer: string): endpoint is string {
  return typeof endpoint === 'string' && !!httpsUrl(endpoint) && new URL(endpoint).host === new URL(issuer).host;
}
export function displayNameFromClaims(name: unknown, preferred: unknown): string {
  const clean = (v: unknown) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').trim() : '';
  return [...(clean(name) || clean(preferred) || 'Player')].slice(0, 64).join('');
}

const redactedQuery = new Set(['code','state','session_state','login_code','ticket']);
export function redactOidcUrl(raw: string): string {
  if (!raw.split('?')[0]?.startsWith('/api/auth/oidc/')) return raw;
  try {
    const u = new URL(raw, 'https://shudu.invalid');
    for (const key of [...u.searchParams.keys()]) if (redactedQuery.has(key.toLowerCase())) u.searchParams.set(key, '[redacted]');
    return u.pathname + u.search;
  } catch { return '/api/auth/oidc/[redacted]'; }
}

/** Only the one hardcoded application scheme can ever appear in handoff markup. */
export function handoffPage(mode: 'login' | 'bind', result: { ticket: string } | { error: string }): string {
  const query = new URLSearchParams({ ...result, mode });
  const url = `libresudoku://oidc/callback?${query}`;
  const htmlUrl = url.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="0;url=${htmlUrl}"><title>LibreSudoku</title><style>body{margin:0;background:#fff5ed;color:#39271d;font:18px system-ui;display:grid;place-items:center;min-height:100dvh}main{text-align:center;padding:32px}a{display:inline-block;margin-top:24px;padding:16px 28px;border-radius:20px;background:#8d502e;color:white;text-decoration:none;box-shadow:0 4px #63351d}</style></head><body><main><h1>LibreSudoku</h1><p>请返回游戏继续</p><a href="${htmlUrl}">返回 LibreSudoku</a></main><script>window.location.replace(${JSON.stringify(url).replaceAll('<', '\\u003c')})</script></body></html>`;
}
