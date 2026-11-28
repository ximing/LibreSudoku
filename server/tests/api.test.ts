import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import jwt from 'jsonwebtoken';
import { buildApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import { migrate } from '../src/db/migrate.js';
import { hashToken } from '../src/auth.js';

// Real PostgreSQL tests. Every row is scoped to this run and removed by FK
// cascades, including if an assertion fails after a successful account insert.
const run = `it_${randomUUID().replaceAll('-','').slice(0,12)}`;
const usernames: string[] = [];
const devices: string[] = [];
let pool: Pool, app: FastifyInstance;
type User = { id: string; username: string | null; displayName: string; avatarSeed: number; isGuest: boolean; createdAt: string };
type AuthResponse = { accessToken: string; refreshToken: string; expiresInSec: number; user: User };
let guest: AuthResponse, player: AuthResponse, other: AuthResponse;
let guestDevice: string;
const password = 'Tabletop-test-123';
const headers = (a: AuthResponse) => ({ authorization: `Bearer ${a.accessToken}` });
const device = () => { const key = `${run}_${randomUUID()}`; devices.push(hashToken(key)); return key; };
const username = () => { const name = `${run}_${usernames.length}`; usernames.push(name); return name; };

async function register() {
  const name = username();
  const result = await app.inject({ method:'POST', url:'/api/v1/auth/register', payload:{ username:name, password } });
  expect(result.statusCode, result.body).toBe(201);
  return result.json<AuthResponse>();
}
const save = (a: AuthResponse, revision = 0, force = false, payload: Record<string,unknown> = { games:[1] }) => app.inject({ method:'PUT', url:'/api/v1/sync/snapshot', headers:headers(a), payload:{ baseRevision:revision, schemaVersion:1, payload, checksum:'test-checksum', deviceName:'Integration test', force } });
const postScore = (a: AuthResponse, overrides: Record<string,unknown> = {}) => app.inject({ method:'POST', url:'/api/v1/scores', headers:headers(a), payload:{ boardHash:`${run}_board`, gameType:run, difficulty:'Easy', durationMs:45000, mistakes:0, hintsUsed:0, ...overrides } });

beforeAll(async () => {
  const url = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!url) throw new Error('Integration tests require TEST_DATABASE_URL or an ignored server/.env with DATABASE_URL');
  pool = createPool(url);
  await migrate(pool);
  app = await buildApp(pool, 'integration-only-secret-'.repeat(3), { rateLimit:false });
  await app.ready();
});
afterAll(async () => {
  if (pool) {
    try { await pool.query('DELETE FROM users WHERE username=ANY($1::text[]) OR device_key_hash=ANY($2::text[])', [usernames,devices]); }
    finally { await app?.close(); await pool.end(); }
  }
});

describe.sequential('Live PostgreSQL API contract', () => {
  test('runtime role is isolated and all application tables exist', async () => {
    const role = await pool.query('SELECT current_user,rolsuper,rolcreatedb,rolcreaterole,rolreplication,rolbypassrls FROM pg_roles WHERE rolname=current_user');
    expect(role.rows[0]).toEqual({ current_user:'libresudoku_app', rolsuper:false, rolcreatedb:false, rolcreaterole:false, rolreplication:false, rolbypassrls:false });
    const tables = await pool.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename");
    expect(tables.rows.map(r => r.tablename)).toEqual(['cloud_saves','game_scores','oidc_handoffs','oidc_identities','oidc_transactions','user_sessions','user_stats_summary','users']);
  });
  test('migration is idempotent', async () => { await migrate(pool); await migrate(pool); });
  test('health and healthz ping the actual database', async () => {
    for (const url of ['/health','/healthz']) {
      const response = await app.inject({ method:'GET',url });
      expect(response.statusCode).toBe(200); expect(response.json()).toEqual({ status:'ok' });
    }
  });
  test('one-tap creates a guest and persists only a hashed device key', async () => {
    const key = device(); guestDevice = key;
    const response = await app.inject({ method:'POST',url:'/api/v1/auth/one-tap',payload:{ deviceKey:key } });
    expect(response.statusCode,response.body).toBe(200);
    guest = response.json();
    expect(guest.user).toMatchObject({ username:null,isGuest:true });
    expect(guest.user.displayName).toMatch(/^Player_[A-F0-9]{4}$/);
    expect(guest.expiresInSec).toBe(900);
    const persisted = await pool.query('SELECT device_key_hash,password_hash FROM users WHERE id=$1',[guest.user.id]);
    expect(persisted.rows[0]).toEqual({ device_key_hash:hashToken(key),password_hash:null });
    const again = await app.inject({ method:'POST',url:'/api/v1/auth/one-tap',payload:{ deviceKey:key,displayName:'Should not overwrite' } });
    expect(again.json().user).toEqual(guest.user);
    expect(again.json().refreshToken).not.toBe(guest.refreshToken);
  });
  test('concurrent one-tap requests converge on one account', async () => {
    const key = device();
    const responses = await Promise.all([1,2].map(() => app.inject({ method:'POST',url:'/api/v1/auth/one-tap',payload:{ deviceKey:key } })));
    responses.forEach(r => expect(r.statusCode,r.body).toBe(200));
    expect(responses[0]!.json().user.id).toBe(responses[1]!.json().user.id);
  });
  test('blank optional display name uses a clean default', async () => {
    const response = await app.inject({ method:'POST',url:'/api/v1/auth/one-tap',payload:{ deviceKey:device(),displayName:'  ' } });
    expect(response.statusCode,response.body).toBe(200); expect(response.json().user.displayName).toMatch(/^Player_[A-F0-9]{4}$/);
  });
  test('register hashes passwords and creates initial stats', async () => {
    player = await register(); other = await register();
    expect(player.user.isGuest).toBe(false);
    const result = await pool.query('SELECT password_hash FROM users WHERE id=$1',[player.user.id]);
    expect(result.rows[0].password_hash).toMatch(/^\$argon2id\$/);
    expect(result.rows[0].password_hash).not.toContain(password);
    expect((await pool.query('SELECT games_completed FROM user_stats_summary WHERE user_id=$1',[player.user.id])).rows[0].games_completed).toBe(0);
  });
  test('usernames are case-insensitively unique', async () => {
    const response = await app.inject({ method:'POST',url:'/api/v1/auth/register',payload:{ username:player.user.username!.toUpperCase(),password } });
    expect(response.statusCode).toBe(409); expect(response.json().error).toBe('username_taken');
  });
  test('login is case-insensitive; bad credentials return a generic 401', async () => {
    const good = await app.inject({ method:'POST',url:'/api/v1/auth/login',payload:{ username:player.user.username!.toUpperCase(),password } });
    expect(good.statusCode,good.body).toBe(200); expect(good.json().user.id).toBe(player.user.id);
    for (const [name,pw] of [[player.user.username!, 'wrong-password'],['no_such_account',password]]) {
      const bad = await app.inject({ method:'POST',url:'/api/v1/auth/login',payload:{ username:name,password:pw } });
      expect(bad.statusCode).toBe(401); expect(bad.json().error).toBe('invalid_credentials');
    }
  });
  test('bind preserves user id, cloud save, scores and existing device login', async () => {
    expect((await save(guest)).statusCode).toBe(200);
    expect((await postScore(guest)).statusCode).toBe(200);
    const name = username();
    const response = await app.inject({ method:'POST',url:'/api/v1/auth/bind',headers:headers(guest),payload:{ username:name,password,displayName:'Bound Player' } });
    expect(response.statusCode,response.body).toBe(200);
    expect(response.json().user).toMatchObject({ id:guest.user.id,isGuest:false,username:name,displayName:'Bound Player' });
    expect((await app.inject({ method:'GET',url:'/api/v1/sync/snapshot',headers:headers(guest) })).json().exists).toBe(true);
    expect((await pool.query('SELECT COUNT(*)::int n FROM game_scores WHERE user_id=$1',[guest.user.id])).rows[0].n).toBe(1);
    const login = await app.inject({ method:'POST',url:'/api/v1/auth/login',payload:{ username:name,password } });
    expect(login.json().user.id).toBe(guest.user.id);
    const deviceLogin = await app.inject({ method:'POST',url:'/api/v1/auth/one-tap',payload:{ deviceKey:guestDevice } });
    expect(deviceLogin.json().user).toMatchObject({ id:guest.user.id,isGuest:false,username:name });
    const again = await app.inject({ method:'POST',url:'/api/v1/auth/bind',headers:headers(guest),payload:{ username:name,password } });
    expect(again.statusCode).toBe(409); expect(again.json().error).toBe('already_bound');
  });
  test('bind collision returns 409 without upgrading the guest', async () => {
    const response = await app.inject({ method:'POST',url:'/api/v1/auth/one-tap',payload:{ deviceKey:device() } });
    const a = response.json<AuthResponse>();
    const collision = await app.inject({ method:'POST',url:'/api/v1/auth/bind',headers:headers(a),payload:{ username:player.user.username,password } });
    expect(collision.statusCode).toBe(409);
    expect((await app.inject({ method:'GET',url:'/api/v1/me',headers:headers(a) })).json().user.isGuest).toBe(true);
  });
  test('refresh rotates, rejects replay, logout revokes access and refresh tokens', async () => {
    const a = await register();
    const rotated = await app.inject({ method:'POST',url:'/api/v1/auth/refresh',payload:{ refreshToken:a.refreshToken } });
    expect(rotated.statusCode,rotated.body).toBe(200);
    const b = rotated.json<AuthResponse>(); expect(b.refreshToken).not.toBe(a.refreshToken);
    expect((await app.inject({ method:'POST',url:'/api/v1/auth/refresh',payload:{ refreshToken:a.refreshToken } })).statusCode).toBe(401);
    expect((await app.inject({ method:'POST',url:'/api/v1/auth/logout',payload:{ refreshToken:b.refreshToken } })).statusCode).toBe(200);
    expect((await app.inject({ method:'GET',url:'/api/v1/me',headers:headers(b) })).statusCode).toBe(401);
    expect((await app.inject({ method:'POST',url:'/api/v1/auth/refresh',payload:{ refreshToken:b.refreshToken } })).statusCode).toBe(401);
  });
  test('concurrent refresh has exactly one winner', async () => {
    const a = await register();
    const responses = await Promise.all([1,2].map(() => app.inject({ method:'POST',url:'/api/v1/auth/refresh',payload:{ refreshToken:a.refreshToken } })));
    expect(responses.map(r => r.statusCode).sort()).toEqual([200,401]);
  });
  test('expired refresh token is rejected', async () => {
    const a = await register();
    await pool.query("UPDATE user_sessions SET expires_at=NOW()-INTERVAL '1 minute' WHERE refresh_token_hash=$1",[hashToken(a.refreshToken)]);
    expect((await app.inject({ method:'POST',url:'/api/v1/auth/refresh',payload:{ refreshToken:a.refreshToken } })).statusCode).toBe(401);
  });
  test('GET/PATCH me update only requested fields and isolate accounts', async () => {
    const response = await app.inject({ method:'PATCH',url:'/api/v1/me',headers:headers(player),payload:{ displayName:'Ceramic Player',avatarSeed:42 } });
    expect(response.statusCode,response.body).toBe(200); expect(response.json().user).toMatchObject({ displayName:'Ceramic Player',avatarSeed:42 });
    expect((await app.inject({ method:'GET',url:'/api/v1/me',headers:headers(other) })).json().user.avatarSeed).toBe(other.user.avatarSeed);
    expect((await app.inject({ method:'PATCH',url:'/api/v1/me',headers:headers(player),payload:{} })).statusCode).toBe(400);
  });
  test('snapshots start absent; account isolation holds', async () => {
    const absent = await app.inject({ method:'GET',url:'/api/v1/sync/snapshot',headers:headers(player) });
    expect(absent.json()).toEqual({ exists:false,revision:0,schemaVersion:1,payload:null,checksum:'',deviceName:'',updatedAt:null });
    const inserted = await save(player); expect(inserted.statusCode,inserted.body).toBe(200); expect(inserted.json().revision).toBe(1);
    expect((await app.inject({ method:'GET',url:'/api/v1/sync/snapshot',headers:headers(other) })).json().exists).toBe(false);
  });
  test('optimistic snapshot update and force conflict resolution', async () => {
    const updated = await save(player,1,false,{ games:[2] }); expect(updated.json().revision).toBe(2);
    const conflict = await save(player,1); expect(conflict.statusCode).toBe(409);
    expect(conflict.json()).toMatchObject({ error:'revision_conflict',serverSnapshot:{ revision:2,payload:{ games:[2] } } });
    const forced = await save(player,0,true,{ games:[3] }); expect(forced.json().revision).toBe(3);
  });
  test('concurrent updates cannot silently lose a save', async () => {
    const results = await Promise.all([save(player,3,false,{ value:'a' }),save(player,3,false,{ value:'b' })]);
    expect(results.map(r => r.statusCode).sort()).toEqual([200,409]);
    expect((await app.inject({ method:'GET',url:'/api/v1/sync/snapshot',headers:headers(player) })).json().revision).toBe(4);
  });
  test('concurrent first writes serialize, returning a conflict for the loser', async () => {
    const a = await register();
    const results = await Promise.all([save(a),save(a)]);
    expect(results.map(r => r.statusCode).sort()).toEqual([200,409]);
  });
  test('snapshots reject non-object payloads and payloads larger than 5 MiB', async () => {
    const bad = await app.inject({ method:'PUT',url:'/api/v1/sync/snapshot',headers:headers(player),payload:{ baseRevision:4,schemaVersion:1,payload:[],checksum:'x' } });
    expect(bad.statusCode).toBe(400);
    const tooLarge = await save(player,4,false,{ data:'x'.repeat(5*1024*1024) });
    expect(tooLarge.statusCode).toBe(413); expect(tooLarge.json().error).toBe('payload_too_large');
    const huge = await save(player,4,false,{ data:'x'.repeat(6*1024*1024) });
    expect(huge.statusCode).toBe(413);
  });
  test('scores deduplicate and only keep lexicographically better results', async () => {
    const first = await postScore(player); expect(first.statusCode,first.body).toBe(200); expect(first.json().improved).toBe(true);
    const worse = await postScore(player,{ durationMs:50000 }); expect(worse.json()).toEqual({ scoreId:first.json().scoreId,improved:false });
    const better = await postScore(player,{ durationMs:40000,mistakes:1 }); expect(better.json().improved).toBe(true);
    const equalTimeBetter = await postScore(player,{ durationMs:40000,mistakes:0 }); expect(equalTimeBetter.json().improved).toBe(true);
    const row = await pool.query('SELECT duration_ms,mistakes FROM game_scores WHERE id=$1',[first.json().scoreId]); expect(row.rows[0]).toEqual({ duration_ms:'40000',mistakes:0 });
  });
  test('score floor, required fields, counters and dates are validated', async () => {
    for (const invalid of [{durationMs:999},{boardHash:''},{mistakes:-1},{isDaily:true},{isDaily:true,dailyDate:'2026-02-30'},{dailyDate:'2026-11-28'}]) {
      const response = await postScore(player,invalid); expect(response.statusCode,response.body).toBe(400);
    }
  });
  test('classic leaderboard selects each player best, ranks ties, and includes off-page myEntry', async () => {
    await postScore(other,{ durationMs:40000,mistakes:1,statsSummary:{ gamesCompleted:8,currentStreak:2,bestStreak:4,dailyStreak:3 } });
    await postScore(player,{ boardHash:`${run}_second`,durationMs:39000,statsSummary:{ gamesCompleted:5,currentStreak:1,bestStreak:3,dailyStreak:2 } });
    const response = await app.inject({ method:'GET',url:`/api/v1/leaderboards/classic?type=${run}&difficulty=Easy&limit=1`,headers:headers(other) });
    expect(response.statusCode,response.body).toBe(200);
    const board = response.json(); expect(board.totalPlayers).toBe(3); expect(board.entries).toHaveLength(1);
    expect(board.entries[0]).toMatchObject({ rank:1,userId:player.user.id,durationMs:39000 });
    expect(board.myEntry).toMatchObject({ rank:2,userId:other.user.id,isMe:true,gamesCompleted:8,dailyStreak:3 });
    const anonymous = await app.inject({ method:'GET',url:`/api/v1/leaderboards/classic?type=${run}&difficulty=Easy` });
    expect(anonymous.json().myEntry).toBe(null); expect(anonymous.json().entries.every((e: { isMe:boolean }) => !e.isMe)).toBe(true);
  });
  test('daily leaderboard is date-specific with one best entry per user', async () => {
    const date = '2998-11-28';
    await postScore(player,{ isDaily:true,dailyDate:date,durationMs:20000,mistakes:1 });
    await postScore(other,{ isDaily:true,dailyDate:date,durationMs:20000,mistakes:0 });
    await postScore(other,{ isDaily:true,dailyDate:date,boardHash:`${run}_daily_second`,durationMs:30000 });
    const response = await app.inject({ method:'GET',url:`/api/v1/leaderboards/daily?date=${date}&limit=1`,headers:headers(player) });
    expect(response.statusCode,response.body).toBe(200); const board = response.json(); expect(board.totalPlayers).toBe(2);
    expect(board.entries[0]).toMatchObject({ rank:1,userId:other.user.id,mistakes:0 }); expect(board.myEntry).toMatchObject({ rank:2,userId:player.user.id });
    const empty = await app.inject({ method:'GET',url:'/api/v1/leaderboards/daily?date=2998-11-27' }); expect(empty.json()).toMatchObject({ entries:[],myEntry:null,totalPlayers:0 });
  });
  test('streak leaderboard uses stats summary and returns authenticated myEntry', async () => {
    const response = await app.inject({ method:'GET',url:'/api/v1/leaderboards/streak?limit=1',headers:headers(player) });
    expect(response.statusCode,response.body).toBe(200); const board = response.json();
    expect(board.myEntry).toMatchObject({ userId:player.user.id,gamesCompleted:5,currentStreak:1,bestStreak:3,dailyStreak:2,isMe:true });
    expect(board.totalPlayers).toBeGreaterThanOrEqual(3);
    const rows = await app.inject({ method:'GET',url:'/api/v1/leaderboards/streak?limit=100' });
    const ranked = rows.json().entries as Array<{ userId:string; rank:number }>;
    expect(ranked.find(e => e.userId===other.user.id)!.rank).toBeLessThan(ranked.find(e => e.userId===player.user.id)!.rank);
  });
  test('private endpoints reject missing or forged access tokens', async () => {
    for (const [method,url] of [['GET','/api/v1/me'],['GET','/api/v1/sync/snapshot'],['POST','/api/v1/scores']] as const) {
      const response = await app.inject({ method,url }); expect(response.statusCode).toBe(401); expect(response.json().error).toBe('unauthorized');
    }
    const forged = await app.inject({ method:'GET',url:'/api/v1/me',headers:{ authorization:`Bearer ${player.accessToken.slice(0,-8)}forged00` } }); expect(forged.statusCode).toBe(401);
    const optionalInvalid = await app.inject({ method:'GET',url:'/api/v1/leaderboards/streak',headers:{ authorization:'Bearer not-a-token' } }); expect(optionalInvalid.statusCode).toBe(401);
  });
  test('access validation rejects expiry, wrong algorithms and missing expiration', async () => {
    const decoded = jwt.decode(player.accessToken) as jwt.JwtPayload;
    const secret = 'integration-only-secret-'.repeat(3);
    const base = { sid:decoded.sid,sub:player.user.id,iss:'libresudoku',aud:'libresudoku-api' };
    for (const token of [
      jwt.sign(base,secret,{ algorithm:'HS256',expiresIn:-1 }),
      jwt.sign(base,secret,{ algorithm:'HS384',expiresIn:900 }),
      jwt.sign(base,secret,{ algorithm:'HS256' }),
    ]) expect((await app.inject({ method:'GET',url:'/api/v1/me',headers:{ authorization:`Bearer ${token}` } })).statusCode).toBe(401);
  });
  test('validation and routing errors share the JSON error envelope', async () => {
    for (const [url,payload] of [['/api/v1/auth/one-tap',{deviceKey:'short'}],['/api/v1/auth/register',{username:'x',password:'123'}]] as const) {
      const response = await app.inject({ method:'POST',url,payload }); expect(response.statusCode).toBe(400); expect(response.json()).toMatchObject({ error:expect.any(String),message:expect.any(String) });
    }
    const missing = await app.inject({ method:'GET',url:'/not-found' }); expect(missing.statusCode).toBe(404); expect(missing.json().error).toBe('not_found');
    const invalid = await app.inject({ method:'POST',url:'/api/v1/auth/register',headers:{'content-type':'application/json'},payload:'{' }); expect(invalid.statusCode).toBe(400); expect(invalid.json().error).toBe('invalid_request');
    for (const query of ['limit=0','limit=101','limit=x','date=2026-02-30']) {
      expect((await app.inject({ method:'GET',url:`/api/v1/leaderboards/daily?${query}` })).statusCode).toBe(400);
    }
  });
  test('authentication requests are rate limited with a JSON response', async () => {
    const limited = await buildApp(pool,'rate-limit-only-secret-'.repeat(3));
    try {
      let status = 0, body: Record<string,unknown> = {};
      for (let i=0;i<31;i++) { const r = await limited.inject({ method:'POST',url:'/api/v1/auth/refresh',payload:{} }); status=r.statusCode; body=r.json(); }
      expect(status).toBe(429); expect(body).toMatchObject({ error:'rate_limited',message:expect.any(String) });
    } finally { await limited.close(); }
  });
});
