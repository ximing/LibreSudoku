import { randomUUID } from 'node:crypto';
import { readConfig } from '../config.js';
import { resolveOidcConfig, type OidcConfig } from './oidc-logic.js';

const USER_ATTR = 'shudu_user_id';
let adminToken: { value: string; exp: number } | null = null;

export class ProvisionError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

function adminReady(env: NodeJS.ProcessEnv): boolean {
  return Boolean(env.OIDC_ADMIN_USER?.trim() && env.OIDC_ADMIN_PASSWORD?.trim());
}

function enabled(): OidcConfig | null {
  if (process.env.NODE_ENV === 'test') return null;
  const env = readConfig();
  const resolved = resolveOidcConfig({ ...env, NODE_ENV: process.env.NODE_ENV });
  return resolved.enabled ? resolved.config : null;
}

const KEYCLOAK_USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function keycloakCreatedUserId(location: string, origin: string, realm: string): string | null {
  try {
    const url = new URL(location);
    if (url.origin !== origin) return null;
    const path = decodeURIComponent(url.pathname).replace(/\/$/, '');
    const prefix = `/admin/realms/${realm}/users/`;
    if (!path.startsWith(prefix)) return null;
    const id = path.slice(prefix.length);
    return KEYCLOAK_USER_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}

function realmOf(issuer: string): { origin: string; realm: string } {
  const url = new URL(issuer);
  const parts = url.pathname.split('/').filter((part) => part.length > 0);
  const realm = parts[0] === 'realms' ? parts[1] : undefined;
  if (!realm) throw new Error('realm');
  return { origin: url.origin, realm };
}

function names(email: string, displayName: string): { firstName: string; lastName: string } {
  const banned = new Set('<>&"\\$%!#?§;*/~|^=[]{}()'.split(''));
  const source = displayName.trim() || email.split('@')[0] || '';
  const cleaned = [...source].filter((ch) => !banned.has(ch) && ch.charCodeAt(0) >= 32).join('').trim();
  const parts = cleaned.split(/\s+/).filter((part) => part.length > 0);
  if (parts.length === 0) return { firstName: '用户', lastName: '用户' };
  if (parts.length === 1) {
    const name = [...parts[0]!].slice(0, 64).join('');
    return { firstName: name, lastName: name };
  }
  const lastName = [...parts[parts.length - 1]!].slice(0, 64).join('');
  const firstName = [...parts.slice(0, -1).join(' ')].slice(0, 64).join('');
  return { firstName: firstName || lastName, lastName };
}

function credential(phc: string): { secretData: string; credentialData: string } | null {
  const parts = phc.split('$');
  if (parts.length !== 6 || parts[1] !== 'argon2id' || parts[2] !== 'v=19' || parts[3] !== 'm=19456,t=2,p=1') return null;
  const salt = Buffer.from(parts[4] ?? '', 'base64');
  const hash = Buffer.from(parts[5] ?? '', 'base64');
  if (salt.length === 0 || hash.length !== 32) return null;
  return {
    secretData: JSON.stringify({ value: hash.toString('base64'), salt: salt.toString('base64'), additionalParameters: {} }),
    credentialData: JSON.stringify({
      hashIterations: 2,
      algorithm: 'argon2',
      additionalParameters: { hashLength: ['32'], memory: ['19456'], type: ['id'], version: ['1.3'], parallelism: ['1'] },
    }),
  };
}

async function adminFetch(url: string, init: RequestInit): Promise<Response> {
  return fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(10_000) });
}

async function token(origin: string): Promise<string> {
  if (adminToken && adminToken.exp > Date.now() + 30_000) return adminToken.value;
  const response = await adminFetch(`${origin}/realms/master/protocol/openid-connect/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams({
      grant_type: 'password',
      client_id: 'admin-cli',
      username: process.env.OIDC_ADMIN_USER ?? '',
      password: process.env.OIDC_ADMIN_PASSWORD ?? '',
    }),
  });
  if (!response.ok) throw new Error('admin token');
  const json = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!json.access_token) throw new Error('admin token');
  adminToken = { value: json.access_token, exp: Date.now() + (json.expires_in ?? 60) * 1000 };
  return json.access_token;
}

async function usersByEmail(cfg: OidcConfig, email: string): Promise<Array<{ id: string }>> {
  const { origin, realm } = realmOf(cfg.issuer);
  const access = await token(origin);
  const query = new URLSearchParams({ email, exact: 'true' });
  const response = await adminFetch(`${origin}/admin/realms/${encodeURIComponent(realm)}/users?${query}`, {
    headers: { authorization: `Bearer ${access}`, accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`lookup ${response.status}`);
  const rows = (await response.json()) as Array<{ id?: string }>;
  return rows.filter((row): row is { id: string } => typeof row.id === 'string');
}

async function removeUser(cfg: OidcConfig, sub: string, access: string): Promise<void> {
  const { origin, realm } = realmOf(cfg.issuer);
  const response = await adminFetch(`${origin}/admin/realms/${encodeURIComponent(realm)}/users/${encodeURIComponent(sub)}`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${access}` },
  });
  if (!response.ok && response.status !== 404) {
    throw new ProvisionError(503, 'oidc_provision_failed', '暂时无法开通统一账号，请稍后再试');
  }
}

export function registrationOidc(): OidcConfig | null {
  const cfg = enabled();
  if (!cfg) return null;
  if (!adminReady(process.env)) throw new ProvisionError(503, 'oidc_provision_failed', '暂时无法开通统一账号，请稍后再试');
  return cfg;
}

export async function assertOidcEmailAvailable(email: string): Promise<void> {
  const cfg = registrationOidc();
  if (!cfg) return;
  let matches: Array<{ id: string }>;
  try {
    matches = await usersByEmail(cfg, email);
  } catch {
    throw new ProvisionError(503, 'oidc_provision_failed', '暂时无法开通统一账号，请稍后再试');
  }
  if (matches.length > 0) throw new ProvisionError(409, 'oidc_email_exists', '该邮箱已存在，请使用统一账号登录');
}

export async function provisionOidcRegistration(
  pool: { query: (sql: string, params: unknown[]) => Promise<unknown> },
  user: { id: string; email: string; displayName: string },
  passwordHash: string,
): Promise<void> {
  const cfg = registrationOidc();
  if (!cfg) return;
  const encoded = credential(passwordHash);
  if (!encoded) throw new ProvisionError(503, 'oidc_provision_failed', '暂时无法开通统一账号，请稍后再试');
  const { origin, realm } = realmOf(cfg.issuer);
  const person = names(user.email, user.displayName);
  let access: string;
  try {
    access = await token(origin);
  } catch {
    throw new ProvisionError(503, 'oidc_provision_failed', '暂时无法开通统一账号，请稍后再试');
  }
  const response = await adminFetch(`${origin}/admin/realms/${encodeURIComponent(realm)}/users`, {
    method: 'POST',
    headers: { authorization: `Bearer ${access}`, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      username: user.email,
      email: user.email,
      emailVerified: true,
      enabled: true,
      firstName: person.firstName,
      lastName: person.lastName,
      attributes: { [USER_ATTR]: [user.id] },
      credentials: [{ type: 'password', temporary: false, secretData: encoded.secretData, credentialData: encoded.credentialData }],
    }),
  });
  if (response.status === 409) throw new ProvisionError(409, 'oidc_email_exists', '该邮箱已存在，请使用统一账号登录');
  if (response.status !== 201 && response.status !== 204) throw new ProvisionError(503, 'oidc_provision_failed', '暂时无法开通统一账号，请稍后再试');
  const location = response.headers.get('location') ?? '';
  const sub = keycloakCreatedUserId(location, origin, realm);
  if (!sub) {
    let created: Array<{ id: string }> = [];
    try {
      created = await usersByEmail(cfg, user.email);
    } catch {
      created = [];
    }
    const createdId = created.length === 1 ? created[0]?.id : undefined;
    if (createdId) await removeUser(cfg, createdId, access);
    throw new ProvisionError(503, 'oidc_provision_failed', '暂时无法开通统一账号，请稍后再试');
  }
  try {
    await pool.query('INSERT INTO oidc_identities(id, user_id, issuer, sub) VALUES($1,$2,$3,$4)', [randomUUID(), user.id, cfg.issuer, sub]);
  } catch (error) {
    await removeUser(cfg, sub, access);
    throw error;
  }
}
