import { createHash, randomInt, randomUUID } from 'node:crypto';
import { createRemoteJWKSet, customFetch, jwtVerify } from 'jose';
import type { JWTPayload } from 'jose';
import type pg from 'pg';
import { ApiError, Auth, hashToken, userColumns } from '../auth.js';
import type { UserRow } from '../auth.js';
import { transaction } from '../db/pool.js';
import { codeChallengeS256, constantTimeEqual, displayNameFromClaims, endpointAllowed, randomOidcToken } from './oidc-logic.js';
import type { OidcConfig } from './oidc-logic.js';

type Discovery = { issuer: string; authorization_endpoint: string; token_endpoint: string; jwks_uri: string };
export type OidcTransaction = { state: string; nonce: string; pkce_verifier: string; mode: 'login' | 'bind'; bind_user_id: string | null; app_challenge: string | null; device_name: string; expires_at: Date; active: boolean; browser: boolean };
const failure = (code = 'OIDC_UNAVAILABLE') => new ApiError(400, code, 'Unable to complete secure sign-in');

function playerEmail(raw: unknown, issuer: string, sub: string): string {
  if (typeof raw !== 'string' || raw.trim() === '') {
    const digest = createHash('sha256').update(`${issuer}\n${sub}`).digest('hex').slice(0, 32);
    return `oidc.${digest}@users.libresudoku.invalid`;
  }
  const email = raw.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw failure('OIDC_EMAIL_INVALID');
  return email;
}

export class OidcService {
  private cachedDiscovery: { doc: Discovery; at: number } | undefined;
  private keySets = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
  constructor(private pool: pg.Pool, private auth: Auth, readonly config: OidcConfig, private fetcher: typeof fetch = fetch) {}

  private async fetchJson(url: string, init: RequestInit = {}): Promise<unknown> {
    const response = await this.fetcher(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(5_000) });
    if (!response.ok) throw failure();
    return response.json();
  }

  private async discovery(): Promise<Discovery> {
    if (this.cachedDiscovery && Date.now() - this.cachedDiscovery.at < 600_000) return this.cachedDiscovery.doc;
    const doc = await this.fetchJson(`${this.config.issuer}/.well-known/openid-configuration`) as Discovery;
    if (!doc || doc.issuer !== this.config.issuer || ![doc.authorization_endpoint, doc.token_endpoint, doc.jwks_uri].every(e => endpointAllowed(e, this.config.issuer))) throw failure();
    this.cachedDiscovery = { doc, at: Date.now() };
    return doc;
  }

  async start(mode: 'login' | 'bind', bindUserId: string | null, appChallenge: string | null, deviceName: string, browser = false): Promise<string> {
    const doc = await this.discovery();
    const state = randomOidcToken(), nonce = randomOidcToken(), verifier = randomOidcToken();
    // Opportunistically bound retention, including unconsumed abandoned logins.
    await this.pool.query('DELETE FROM oidc_transactions WHERE expires_at < NOW()');
    await this.pool.query('DELETE FROM oidc_handoffs WHERE expires_at < NOW()');
    await this.pool.query(`INSERT INTO oidc_transactions(state,nonce,pkce_verifier,mode,bind_user_id,app_challenge,device_name,browser,expires_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,NOW()+INTERVAL '10 minutes')`, [state,nonce,verifier,mode,bindUserId,appChallenge,deviceName,browser]);
    const url = new URL(doc.authorization_endpoint);
    url.search = new URLSearchParams({ response_type:'code', client_id:this.config.clientId, redirect_uri:this.config.redirectUri, scope:this.config.scopes, state, nonce, code_challenge:codeChallengeS256(verifier), code_challenge_method:'S256' }).toString();
    return url.toString();
  }

  async consumeState(state: unknown): Promise<OidcTransaction> {
    if (typeof state !== 'string' || !/^[\w-]{43}$/.test(state)) throw failure('OIDC_STATE');
    // DELETE RETURNING is the replay barrier even for expired/denied callbacks.
    const result = await this.pool.query('DELETE FROM oidc_transactions WHERE state=$1 RETURNING *, expires_at>NOW() AS active', [state]);
    const tx = result.rows[0] as OidcTransaction | undefined;
    if (!tx || !constantTimeEqual(tx.state, state)) throw failure('OIDC_STATE');
    return tx;
  }

  private async verifiedClaims(code: string, tx: OidcTransaction): Promise<JWTPayload> {
    const doc = await this.discovery();
    const tokens = await this.fetchJson(doc.token_endpoint, { method:'POST', headers:{ 'content-type':'application/x-www-form-urlencoded', accept:'application/json' }, body: new URLSearchParams({ grant_type:'authorization_code', code, redirect_uri:this.config.redirectUri, client_id:this.config.clientId, client_secret:this.config.clientSecret, code_verifier:tx.pkce_verifier }) }) as { access_token?: unknown; id_token?: unknown };
    if (!tokens || typeof tokens.access_token !== 'string' || typeof tokens.id_token !== 'string') throw failure('OIDC_DENIED');
    let keys = this.keySets.get(doc.jwks_uri);
    if (!keys) {
      keys = createRemoteJWKSet(new URL(doc.jwks_uri), { timeoutDuration:5_000, cooldownDuration:30_000, cacheMaxAge:600_000,
        [customFetch]: (url, init) => this.fetcher(url, { ...init, redirect:'error' }) });
      this.keySets.set(doc.jwks_uri, keys);
    }
    // Pin asymmetric RS256 regardless of untrusted token headers/discovery suggestions.
    try {
      const access = await jwtVerify(tokens.access_token, keys, { issuer:this.config.issuer, audience:this.config.audience, algorithms:['RS256'], requiredClaims:['exp','sub'] });
      const id = await jwtVerify(tokens.id_token, keys, { issuer:this.config.issuer, audience:this.config.clientId, algorithms:['RS256'], requiredClaims:['exp','sub','nonce'] });
      if (typeof access.payload.sub !== 'string' || !access.payload.sub.trim() || id.payload.sub !== access.payload.sub) throw failure('OIDC_SUBJECT');
      if (id.payload.aud !== this.config.clientId) throw failure('OIDC_AUDIENCE');
      if (!constantTimeEqual(tx.nonce, id.payload.nonce)) throw failure('OIDC_STATE');
      // Only claims escape this method; Keycloak access/ID tokens are discarded.
      return id.payload;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw failure('OIDC_TOKEN');
    }
  }

  async complete(tx: OidcTransaction, code: unknown, providerError?: unknown): Promise<{ ticket: string } | { browser: true }> {
    // Compare against PostgreSQL's clock (the same clock that wrote the TTL),
    // rather than assuming the app host and database host have identical clocks.
    if (!tx.active) throw failure('OIDC_STATE');
    if (providerError) throw failure('OIDC_DENIED');
    if (typeof code !== 'string' || !code || code.length > 2048) throw failure('OIDC_DENIED');
    const claims = await this.verifiedClaims(code, tx);
    return transaction(this.pool, async client => {
      // Serialize JIT/bind races for the same external identity. A verified email
      // matches an existing local player; username and shudu_user_id do not.
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`shudu:${this.config.issuer}:${claims.sub}`]);
      const identity = (await client.query('SELECT user_id FROM oidc_identities WHERE issuer=$1 AND sub=$2', [this.config.issuer,claims.sub])).rows[0];
      let userId: string;
      if (tx.mode === 'bind') {
        if (!tx.bind_user_id) throw failure('OIDC_BIND_SESSION');
        const current = await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [tx.bind_user_id]);
        if (!current.rowCount) throw failure('OIDC_BIND_SESSION');
        if (identity && identity.user_id !== tx.bind_user_id) throw failure('OIDC_IDENTITY_TAKEN');
        const other = (await client.query('SELECT sub FROM oidc_identities WHERE user_id=$1 AND issuer=$2', [tx.bind_user_id,this.config.issuer])).rows[0];
        if (other && other.sub !== claims.sub) throw failure('OIDC_IDENTITY_EXISTS');
        userId = tx.bind_user_id;
      } else if (identity) userId = identity.user_id;
      else {
        if (typeof claims.sub !== 'string') throw failure('OIDC_SUBJECT');
        const email = playerEmail(claims.email, this.config.issuer, claims.sub);
        const owner = email
          ? (await client.query('SELECT id FROM users WHERE lower(email)=$1', [email])).rows[0]
          : undefined;
        if (owner) {
          const other = (await client.query('SELECT sub FROM oidc_identities WHERE user_id=$1 AND issuer=$2', [owner.id, this.config.issuer])).rows[0];
          if (other && other.sub !== claims.sub) throw failure('OIDC_IDENTITY_EXISTS');
          userId = owner.id;
        } else {
          userId = randomUUID();
          await client.query('INSERT INTO users(id,display_name,avatar_seed,is_guest,email) VALUES($1,$2,$3,false,$4)', [userId,displayNameFromClaims(claims.name,claims.preferred_username),randomInt(0,2147483647),email]);
          await client.query('INSERT INTO user_stats_summary(user_id) VALUES($1)', [userId]);
        }
      }
      await client.query('INSERT INTO oidc_identities(id,user_id,issuer,sub) VALUES($1,$2,$3,$4) ON CONFLICT (issuer, sub) DO NOTHING', [randomUUID(),userId,this.config.issuer,claims.sub]);
      const stored = (await client.query('SELECT user_id FROM oidc_identities WHERE issuer=$1 AND sub=$2', [this.config.issuer, claims.sub])).rows[0];
      if (!stored || stored.user_id !== userId) throw failure('OIDC_IDENTITY_TAKEN');
      await client.query('UPDATE users SET is_guest=false,last_login_at=NOW() WHERE id=$1', [userId]);
      if (!tx.app_challenge) return { browser:true };
      const ticket = randomOidcToken();
      await client.query(`INSERT INTO oidc_handoffs(ticket_hash,user_id,mode,app_challenge,device_name,expires_at) VALUES($1,$2,$3,$4,$5,NOW()+INTERVAL '60 seconds')`, [hashToken(ticket),userId,tx.mode,tx.app_challenge,tx.device_name]);
      return { ticket };
    });
  }

  async exchange(ticket: string, appVerifier: string, deviceName?: string) {
    // Consumption commits even for a wrong verifier: a stolen ticket gets one
    // attempt, and can never be replayed after a successful app exchange.
    const result = await this.pool.query(`UPDATE oidc_handoffs SET consumed_at=NOW() WHERE ticket_hash=$1 AND consumed_at IS NULL AND expires_at>NOW() RETURNING user_id,app_challenge,device_name`, [hashToken(ticket)]);
    const handoff = result.rows[0];
    if (!handoff || !constantTimeEqual(handoff.app_challenge, codeChallengeS256(appVerifier))) throw new ApiError(401, 'OIDC_HANDOFF', 'Handoff ticket is invalid or expired');
    return transaction(this.pool, async client => {
      const user = await client.query(`UPDATE users SET last_login_at=NOW() WHERE id=$1 RETURNING ${userColumns}`, [handoff.user_id]);
      if (!user.rowCount) throw failure();
      return this.auth.issue(client, user.rows[0] as UserRow, deviceName ?? handoff.device_name);
    });
  }
}
