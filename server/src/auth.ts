import { createHash, randomBytes, randomUUID } from 'node:crypto';
import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import type pg from 'pg';
import { z } from 'zod';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { transaction } from './db/pool.js';
import { assertOidcEmailAvailable, provisionOidcRegistration, ProvisionError, registrationOidc } from './auth/oidc-provision.js';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details: Record<string, unknown> = {}) { super(message); }
}

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
export const accessTTL = 900;
const refreshTTL = 30 * 24 * 60 * 60 * 1000;
const randomToken = () => randomBytes(32).toString('base64url');
const uuid = z.string().uuid();
const text = z.string().trim().min(1).max(64).refine(v => !v.includes('\0'));
const displayName = z.preprocess(v => typeof v === 'string' && !v.trim() ? undefined : v, text.optional());
const deviceName = z.string().trim().max(128).refine(v => !v.includes('\0')).default('');
const credentials = { username: z.string().trim().regex(/^[a-zA-Z0-9_]{3,24}$/), password: z.string().min(6).max(128) };
const emailField = z.string().trim().email().max(255).optional();
const passwordParams = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
export const userColumns = 'id, username, display_name, avatar_seed, is_guest, created_at, (password_hash IS NOT NULL) AS has_password, EXISTS(SELECT 1 FROM oidc_identities oi WHERE oi.user_id=users.id) AS oidc_linked';
export type UserRow = { id: string; username: string | null; display_name: string; avatar_seed: number; is_guest: boolean; created_at: Date; has_password: boolean; oidc_linked: boolean };

export function userView(row: UserRow) {
  return { id: row.id, username: row.username, displayName: row.display_name, avatarSeed: row.avatar_seed, isGuest: row.is_guest, createdAt: row.created_at.toISOString(), oidcLinked: row.oidc_linked, hasPassword: row.has_password };
}

export class Auth {
  // WeakMap avoids retaining requests or accidentally serializing credentials.
  private identities = new WeakMap<FastifyRequest, string>();
  private dummyHash: Promise<string>;
  constructor(private pool: pg.Pool, private secret: string) {
    if (secret.length < 32) throw new Error('JWT_SECRET is too short');
    this.dummyHash = argon2.hash(randomToken(), { type: argon2.argon2id });
  }

  id(request: FastifyRequest) {
    const id = this.identities.get(request);
    if (!id) throw new ApiError(401, 'unauthorized', 'A valid Bearer access token is required');
    return id;
  }

  async authenticate(request: FastifyRequest, optional = false) {
    const header = request.headers.authorization;
    if (!header && optional) return;
    const match = header?.match(/^Bearer ([^\s]+)$/i);
    if (!match || match[1]!.length > 4096) throw new ApiError(401, 'unauthorized', 'A valid Bearer access token is required');
    let claims: jwt.JwtPayload;
    try {
      const decoded = jwt.verify(match[1]!, this.secret, { algorithms: ['HS256'], issuer: 'libresudoku', audience: 'libresudoku-api', maxAge: '15m' });
      if (typeof decoded === 'string' || !uuid.safeParse(decoded.sub).success || !uuid.safeParse(decoded.sid).success || typeof decoded.exp !== 'number') throw new Error('Invalid claims');
      claims = decoded;
    } catch { throw new ApiError(401, 'unauthorized', 'Access token is invalid or expired'); }
    const session = await this.pool.query('SELECT 1 FROM user_sessions WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL AND expires_at>NOW()', [claims.sid, claims.sub]);
    if (!session.rowCount) throw new ApiError(401, 'unauthorized', 'Session is no longer active');
    this.identities.set(request, claims.sub!);
  }

  private access(userId: string, sessionId: string) {
    return jwt.sign({ sid: sessionId }, this.secret, { algorithm: 'HS256', subject: userId, issuer: 'libresudoku', audience: 'libresudoku-api', expiresIn: accessTTL });
  }

  async issue(client: pg.PoolClient, user: UserRow, name: string) {
    const sessionId = randomUUID(), refreshToken = randomToken();
    await client.query('INSERT INTO user_sessions(id,user_id,refresh_token_hash,device_name,expires_at) VALUES($1,$2,$3,$4,$5)', [sessionId, user.id, hashToken(refreshToken), name, new Date(Date.now()+refreshTTL)]);
    return { accessToken: this.access(user.id, sessionId), refreshToken, expiresInSec: accessTTL, user: userView(user) };
  }

  async routes(app: FastifyInstance) {
    const auth = async (r: FastifyRequest) => { await this.authenticate(r); };
    app.post('/api/v1/auth/one-tap', async request => {
      const body = z.object({ deviceKey: z.string().min(16).max(1024), deviceName, displayName }).strict().parse(request.body);
      const hash = hashToken(body.deviceKey), avatar = parseInt(hash.slice(0, 8), 16) & 0x7fffffff;
      return transaction(this.pool, async client => {
        const result = await client.query(`INSERT INTO users(id,device_key_hash,display_name,avatar_seed,is_guest) VALUES($1,$2,$3,$4,true)
          ON CONFLICT(device_key_hash) DO UPDATE SET last_login_at=NOW() RETURNING ${userColumns}`, [randomUUID(), hash, body.displayName ?? `Player_${hash.slice(0,4).toUpperCase()}`, avatar]);
        const user = result.rows[0] as UserRow;
        await client.query('INSERT INTO user_stats_summary(user_id) VALUES($1) ON CONFLICT DO NOTHING', [user.id]);
        return this.issue(client, user, body.deviceName);
      });
    });

    app.post('/api/v1/auth/register', async (request, reply) => {
      const body = z.object({ ...credentials, displayName, deviceName, email: emailField }).strict().parse(request.body);
      const email = body.email?.trim().toLowerCase();
      let oidc = false;
      try {
        oidc = registrationOidc() !== null;
      } catch (error) {
        if (error instanceof ProvisionError) throw new ApiError(error.status, error.code, error.message);
        throw error;
      }
      if (oidc && !email) throw new ApiError(400, 'email_required', 'Email is required');
      if (email && oidc) {
        try { await assertOidcEmailAvailable(email); }
        catch (error) {
          if (error instanceof ProvisionError) throw new ApiError(error.status, error.code, error.message);
          throw error;
        }
      }
      const passwordHash = await argon2.hash(body.password, passwordParams);
      const id = randomUUID();
      const response = await transaction(this.pool, async client => {
        const result = await client.query(`INSERT INTO users(id,username,display_name,password_hash,avatar_seed,email) VALUES($1,$2,$3,$4,$5,$6) RETURNING ${userColumns}`,
          [id, body.username, body.displayName ?? body.username, passwordHash, parseInt(hashToken(id).slice(0,8),16)&0x7fffffff, email ?? null]);
        await client.query('INSERT INTO user_stats_summary(user_id) VALUES($1)', [id]);
        return this.issue(client, result.rows[0] as UserRow, body.deviceName);
      });
      if (email && oidc) {
        try {
          await provisionOidcRegistration(this.pool, { id, email, displayName: body.displayName ?? body.username }, passwordHash);
        } catch (error) {
          await this.pool.query('DELETE FROM users WHERE id=$1', [id]);
          if (error instanceof ProvisionError) throw new ApiError(error.status, error.code, error.message);
          throw error;
        }
      }
      return reply.code(201).send(response);
    });

    app.post('/api/v1/auth/login', async request => {
      const body = z.object({ username: z.string().trim().min(1).max(24), password: z.string().min(1).max(128), deviceName }).strict().parse(request.body);
      const result = await this.pool.query(`SELECT ${userColumns}, password_hash FROM users WHERE LOWER(username)=LOWER($1)`, [body.username]);
      const row = result.rows[0] as (UserRow & { password_hash: string | null }) | undefined;
      // Password-less OIDC/device accounts never pass null to argon2.
      const valid = row?.password_hash ? await argon2.verify(row.password_hash, body.password) : (await argon2.verify(await this.dummyHash, body.password), false);
      if (!row || !valid) throw new ApiError(401, 'invalid_credentials', 'Username or password is incorrect');
      return transaction(this.pool, async client => {
        await client.query('UPDATE users SET last_login_at=NOW() WHERE id=$1', [row.id]);
        return this.issue(client, row, body.deviceName);
      });
    });

    app.post('/api/v1/auth/bind', { preHandler: auth }, async request => {
      const body = z.object({ ...credentials, displayName, email: emailField }).strict().parse(request.body);
      const email = body.email?.trim().toLowerCase();
      let oidc = false;
      try {
        oidc = registrationOidc() !== null;
      } catch (error) {
        if (error instanceof ProvisionError) throw new ApiError(error.status, error.code, error.message);
        throw error;
      }
      if (oidc && !email) throw new ApiError(400, 'email_required', 'Email is required');
      if (email && oidc) {
        try { await assertOidcEmailAvailable(email); }
        catch (error) {
          if (error instanceof ProvisionError) throw new ApiError(error.status, error.code, error.message);
          throw error;
        }
      }
      const passwordHash = await argon2.hash(body.password, passwordParams);
      const userId = this.id(request);
      const response = await transaction(this.pool, async client => {
        const current = await client.query('SELECT is_guest FROM users WHERE id=$1 FOR UPDATE', [userId]);
        if (!current.rows[0]?.is_guest) throw new ApiError(409, 'already_bound', 'This account already has login credentials');
        const result = await client.query(`UPDATE users SET username=$2,password_hash=$3,is_guest=false,display_name=COALESCE($4,display_name),email=COALESCE($5,email) WHERE id=$1 RETURNING ${userColumns}`,
          [userId, body.username, passwordHash, body.displayName ?? null, email ?? null]);
        return { user: userView(result.rows[0] as UserRow) };
      });
      if (email && oidc) {
        try {
          await provisionOidcRegistration(this.pool, { id: userId, email, displayName: body.displayName ?? body.username }, passwordHash);
        } catch (error) {
          await this.pool.query('UPDATE users SET username=NULL,password_hash=NULL,is_guest=true,email=NULL WHERE id=$1', [userId]);
          if (error instanceof ProvisionError) throw new ApiError(error.status, error.code, error.message);
          throw error;
        }
      }
      return response;
    });

    app.post('/api/v1/auth/refresh', async request => {
      const { refreshToken: old } = z.object({ refreshToken: z.string().min(1).max(256) }).strict().parse(request.body);
      return transaction(this.pool, async client => {
        // UPDATE locks and rechecks the old hash, so a concurrent/replayed token loses.
        const next = randomToken();
        const result = await client.query(`UPDATE user_sessions SET refresh_token_hash=$2,expires_at=$3 WHERE refresh_token_hash=$1 AND revoked_at IS NULL AND expires_at>NOW() RETURNING id,user_id`, [hashToken(old), hashToken(next), new Date(Date.now()+refreshTTL)]);
        const session = result.rows[0];
        if (!session) throw new ApiError(401, 'invalid_refresh_token', 'Refresh token is invalid or expired');
        const user = await client.query(`SELECT ${userColumns} FROM users WHERE id=$1`, [session.user_id]);
        return { accessToken: this.access(session.user_id, session.id), refreshToken: next, expiresInSec: accessTTL, user: userView(user.rows[0] as UserRow) };
      });
    });

    app.post('/api/v1/auth/logout', async request => {
      const body = z.object({ refreshToken: z.string().min(1).max(256) }).strict().parse(request.body);
      await this.pool.query('UPDATE user_sessions SET revoked_at=COALESCE(revoked_at,NOW()) WHERE refresh_token_hash=$1', [hashToken(body.refreshToken)]);
      return { status: 'ok' };
    });

    app.get('/api/v1/me', { preHandler: auth }, async request => {
      const result = await this.pool.query(`SELECT ${userColumns} FROM users WHERE id=$1`, [this.id(request)]);
      if (!result.rows[0]) throw new ApiError(401, 'unauthorized', 'Account no longer exists');
      return { user: userView(result.rows[0] as UserRow) };
    });
    app.patch('/api/v1/me', { preHandler: auth }, async request => {
      const body = z.object({ displayName: text.optional(), avatarSeed: z.number().int().min(0).max(2147483647).optional() }).strict().refine(v => v.displayName !== undefined || v.avatarSeed !== undefined, 'Provide a profile field').parse(request.body);
      const result = await this.pool.query(`UPDATE users SET display_name=COALESCE($2,display_name),avatar_seed=COALESCE($3,avatar_seed) WHERE id=$1 RETURNING ${userColumns}`, [this.id(request), body.displayName ?? null, body.avatarSeed ?? null]);
      if (!result.rows[0]) throw new ApiError(401, 'unauthorized', 'Account no longer exists');
      return { user: userView(result.rows[0] as UserRow) };
    });
  }
}
