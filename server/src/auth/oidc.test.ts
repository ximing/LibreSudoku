import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import type { JWTPayload } from 'jose';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { buildApp } from '../app.js';
import { hashToken } from '../auth.js';
import { createPool } from '../db/pool.js';
import { migrate } from '../db/migrate.js';
import { codeChallengeS256, constantTimeEqual, displayNameFromClaims, endpointAllowed, handoffPage, randomOidcToken, redactOidcUrl, resolveOidcConfig } from './oidc-logic.js';

const run = randomUUID(), issuer = `https://oidc.shudu.test/realms/${run}`;
const env = { OIDC_ISSUER:issuer, OIDC_CLIENT_ID:'shudu', OIDC_CLIENT_SECRET:'mock-provider-secret-only', OIDC_AUDIENCE:'shudu-api', OIDC_REDIRECT_URI:'https://shudu.aimo.plus/api/auth/oidc/callback', WEB_ORIGIN:'https://shudu.aimo.plus' };
const states: string[] = [], devices: string[] = [];
const registeredIds: string[] = [];
let pool: Pool, app: FastifyInstance;
let keys: Awaited<ReturnType<typeof generateKeyPair>>, jwk: Awaited<ReturnType<typeof exportJWK>>;
const providerCodes = new Map<string, { nonce: string; challenge: string; sub: string; access?: JWTPayload; id?: JWTPayload; algorithm?: 'HS256' | 'none'; badSignature?: boolean }>();
const fetches: Array<{url:string; redirect:unknown}> = [];
const logs: string[] = [];
const logStream = new Writable({ write(chunk, _encoding, next) { logs.push(String(chunk)); next(); } });
const headers = (token: string) => ({ authorization:`Bearer ${token}` });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers:{'content-type':'application/json'} });

const providerFetch: typeof fetch = async (input, init) => {
  const url = String(input);
  fetches.push({url,redirect:init?.redirect});
  if (url === `${issuer}/.well-known/openid-configuration`) return json({ issuer, authorization_endpoint:`${issuer}/authorize`, token_endpoint:`${issuer}/token`, jwks_uri:`${issuer}/jwks` });
  if (url === `${issuer}/jwks`) return json({keys:[jwk]});
  if (url === `${issuer}/token`) {
    const form = new URLSearchParams(String(init?.body)), c = providerCodes.get(form.get('code') ?? '');
    if (!c || codeChallengeS256(form.get('code_verifier') ?? '') !== c.challenge || form.get('client_secret') !== env.OIDC_CLIENT_SECRET || form.get('redirect_uri') !== env.OIDC_REDIRECT_URI) return json({error:'invalid_grant'},400);
    providerCodes.delete(form.get('code')!);
    const base = { iss:issuer, sub:c.sub, iat:Math.floor(Date.now()/1000), exp:Math.floor(Date.now()/1000)+300 };
    const access = {...base,aud:'shudu-api',...c.access}, id = {...base,aud:'shudu',nonce:c.nonce,name:'OIDC Player',...c.id};
    const sign = async (claims: JWTPayload) => {
      if (c.algorithm === 'none') return `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.`;
      if (c.algorithm === 'HS256') return new SignJWT(claims).setProtectedHeader({alg:'HS256'}).sign(new Uint8Array(32).fill(7));
      const key = c.badSignature ? (await generateKeyPair('RS256')).privateKey : keys.privateKey;
      return new SignJWT(claims).setProtectedHeader({alg:'RS256',kid:'shudu-test-key'}).sign(key);
    };
    return json({access_token:await sign(access),id_token:await sign(id)});
  }
  throw new Error('Unexpected provider request');
};

type Begin = { state: string; nonce: string; challenge: string; verifier: string; authorize: URL };
async function begin(options: { mode?: 'login' | 'bind'; token?: string } = {}): Promise<Begin> {
  const verifier = randomOidcToken();
  const res = await app.inject({ method:'POST',url:'/api/auth/oidc/mobile/start',...(options.token ? {headers:headers(options.token)} : {}),payload:{mode:options.mode ?? 'login',appChallenge:codeChallengeS256(verifier),deviceName:'Mock Android'} });
  expect(res.statusCode,res.body).toBe(200);
  const authorize = new URL(res.json().authorizeUrl), state = authorize.searchParams.get('state')!;
  states.push(state);
  return { state,nonce:authorize.searchParams.get('nonce')!,challenge:authorize.searchParams.get('code_challenge')!,verifier,authorize };
}
async function callback(b: Begin, sub: string, tweaks: Partial<NonNullable<ReturnType<typeof providerCodes.get>>> = {}) {
  const code = randomOidcToken();
  providerCodes.set(code,{nonce:b.nonce,challenge:b.challenge,sub,...tweaks});
  const res = await app.inject({method:'GET',url:`/api/auth/oidc/callback?state=${b.state}&code=${code}&session_state=never-log-this`});
  expect(res.statusCode).toBe(200);
  return res;
}
function ticketFrom(html: string): string {
  const ticket = html.match(/ticket=([\w-]{43})/)?.[1];
  expect(ticket,html).toBeTruthy();
  return ticket!;
}
const exchange = (ticket:string, verifier:string) => app.inject({method:'POST',url:'/api/auth/oidc/mobile/exchange',payload:{ticket,appVerifier:verifier}});
async function oidcLogin(sub: string = randomUUID()) {
  const b = await begin(), cb = await callback(b,sub), ticket = ticketFrom(cb.body), res = await exchange(ticket,b.verifier);
  expect(res.statusCode,res.body).toBe(200);
  return res.json();
}
async function guest() {
  const deviceKey = randomOidcToken(); devices.push(hashToken(deviceKey));
  return (await app.inject({method:'POST',url:'/api/v1/auth/one-tap',payload:{deviceKey,displayName:'Keep My Name'}})).json();
}

describe('OIDC pure validation and PKCE', () => {
  test('all empty disables quietly even when scopes or web origin is set', () => {
    expect(resolveOidcConfig({})).toEqual({enabled:false,missing:[]});
    expect(resolveOidcConfig({OIDC_SCOPES:'openid profile email',WEB_ORIGIN:env.WEB_ORIGIN})).toEqual({enabled:false,missing:[]});
  });
  test('all required values enable, normalized issuer and default scopes', () => {
    const result = resolveOidcConfig({...env,OIDC_ISSUER:issuer+'/'});
    expect(result).toMatchObject({enabled:true,config:{issuer,scopes:'openid profile email'}});
  });
  test('partial config disables with key names only', () => {
    const result = resolveOidcConfig({OIDC_CLIENT_SECRET:'never-log-secret'});
    expect(result).toEqual({enabled:false,missing:['OIDC_ISSUER','OIDC_CLIENT_ID','OIDC_REDIRECT_URI','OIDC_AUDIENCE']});
    expect(JSON.stringify(result)).not.toContain('never-log-secret');
  });
  test.each([
    {OIDC_ISSUER:'http://untrusted.test'}, {OIDC_ISSUER:'https://name:secret@bad.test'},
    {OIDC_REDIRECT_URI:'https://evil.test/api/auth/oidc/callback'}, {OIDC_REDIRECT_URI:'https://shudu.aimo.plus/wrong'},
    {OIDC_REDIRECT_URI:env.OIDC_REDIRECT_URI+'?code=secret'}, {OIDC_CLIENT_SECRET:'short'},
    {OIDC_CLIENT_ID:'bad id'}, {OIDC_AUDIENCE:'bad audience'}, {OIDC_SCOPES:'openid offline_access'},
    {WEB_ORIGIN:'https://shudu.aimo.plus/other'},
  ])('invalid OIDC configuration fails closed: %j', override => expect(resolveOidcConfig({...env,...override}).enabled).toBe(false));
  test('localhost http is accepted outside production and rejected in production', () => {
    const local = {...env, NODE_ENV:'development', WEB_ORIGIN:'http://localhost:3020', OIDC_REDIRECT_URI:'http://localhost:3020/api/auth/oidc/callback'};
    expect(resolveOidcConfig(local)).toMatchObject({enabled:true, config:{webOrigin:'http://localhost:3020', redirectUri:local.OIDC_REDIRECT_URI, issuer}});
    expect(resolveOidcConfig({...local, NODE_ENV:'production'}).enabled).toBe(false);
    expect(resolveOidcConfig({...local, NODE_ENV:undefined}).enabled).toBe(true);
    for (const bad of [
      {WEB_ORIGIN:'http://127.0.0.1:3020', OIDC_REDIRECT_URI:'http://127.0.0.1:3020/api/auth/oidc/callback'},
      {WEB_ORIGIN:'http://localhost.evil.test:3020', OIDC_REDIRECT_URI:'http://localhost.evil.test:3020/api/auth/oidc/callback'},
      {OIDC_ISSUER:'http://localhost:3020'},
    ]) expect(resolveOidcConfig({...local, ...bad}).enabled).toBe(false);
  });
  test('RFC 7636 S256 vector, random entropy and constant time equality', () => {
    expect(codeChallengeS256('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
    expect(randomOidcToken()).toMatch(/^[\w-]{43}$/);
    expect(randomOidcToken()).not.toBe(randomOidcToken());
    expect(constantTimeEqual('same','same')).toBe(true);
    expect(constantTimeEqual('same','different')).toBe(false);
    expect(constantTimeEqual('same',undefined)).toBe(false);
  });
  test('discovery endpoints require HTTPS, same host, no credentials/fragments', () => {
    expect(endpointAllowed(issuer+'/token',issuer)).toBe(true);
    for (const bad of ['http://oidc.shudu.test/token','https://other.test/token','https://user@oidc.shudu.test/token',issuer+'/token#x',undefined]) expect(endpointAllowed(bad,issuer)).toBe(false);
  });
  test('names have safe fallback and bounded control-free profile copy', () => {
    expect(displayNameFromClaims('\0','Candidate')).toBe('Candidate');
    expect(displayNameFromClaims(null,null)).toBe('Player');
    expect([...displayNameFromClaims('A'.repeat(100),null)]).toHaveLength(64);
  });
  test('request redaction includes encoded, repeated, mixed-case keys and tickets', () => {
    const safe = redactOidcUrl('/api/auth/oidc/callback?code=CODE&st%61te=STATE&state=STATE2&session_state=SESSION&login_code=LOGIN&ticket=TICKET&TICKET=UPPER&mode=bind');
    for (const secret of ['CODE','STATE2','SESSION','LOGIN','TICKET','UPPER']) expect(safe).not.toContain('='+secret);
    expect(safe).toContain('mode=bind');
    expect(redactOidcUrl('/health?a=1')).toBe('/health?a=1');
  });
  test('handoff HTML has automatic redirects and a localized fallback anchor', () => {
    const page = handoffPage('bind',{ticket:'abc'});
    expect(page).toContain('http-equiv="refresh"'); expect(page).toContain('window.location.replace(');
    expect(page).toContain('返回 LibreSudoku'); expect(page).toContain('libresudoku://oidc/callback?ticket=abc');
    expect(handoffPage('login',{error:'OIDC_STATE'})).toContain('error=OIDC_STATE');
  });
});

beforeAll(async () => {
  const url = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!url) throw new Error('OIDC integration tests require the ignored server/.env DATABASE_URL');
  pool = createPool(url); await migrate(pool);
  keys = await generateKeyPair('RS256'); jwk = {...await exportJWK(keys.publicKey),kid:'shudu-test-key',alg:'RS256',use:'sig'};
  app = await buildApp(pool,'oidc-test-session-secret-'.repeat(3),{rateLimit:false,oidcEnv:env,oidcFetch:providerFetch,logger:{stream:logStream}});
  await app.ready();
});
afterAll(async () => {
  if (!pool) return;
  try {
    await pool.query('DELETE FROM oidc_transactions WHERE state=ANY($1::text[])',[states]);
    await pool.query('DELETE FROM users WHERE id IN (SELECT user_id FROM oidc_identities WHERE issuer=$1) OR device_key_hash=ANY($2::text[]) OR id=ANY($3::uuid[])',[issuer,devices,registeredIds]);
  } finally { await app?.close(); await pool.end(); }
});

describe.sequential('Mocked RS256 provider with real PostgreSQL OIDC flows', () => {
  test('status is local only; disabled browser start redirects home', async () => {
    const before = fetches.length;
    expect((await app.inject('/api/auth/oidc/status')).json()).toEqual({enabled:true,webEnabled:true});
    expect(fetches.length).toBe(before);
    const off = await buildApp(pool,'disabled-oidc-test-secret-'.repeat(3),{oidcEnv:{},rateLimit:false,oidcFetch:async()=>{throw Error('Must not fetch');}});
    try {
      expect((await off.inject('/api/auth/oidc/status')).json()).toEqual({enabled:false,webEnabled:false});
      const start = await off.inject('/api/auth/oidc/start'); expect(start.statusCode).toBe(302); expect(start.headers.location).toBe('/');
      const mobile = await off.inject({method:'POST',url:'/api/auth/oidc/mobile/start',payload:{appChallenge:randomOidcToken()}});
      expect(mobile.statusCode).toBe(503); expect(mobile.json()).toEqual({error:'oidc_disabled',message:'OIDC is not configured'});
    } finally {await off.close();}
  });
  test('browser start creates server-side PKCE transaction and redirects to provider', async () => {
    const r = await app.inject('/api/auth/oidc/start'); expect(r.statusCode).toBe(302);
    const url = new URL(r.headers.location!); const state = url.searchParams.get('state')!; states.push(state);
    const tx = (await pool.query('SELECT * FROM oidc_transactions WHERE state=$1',[state])).rows[0];
    expect(tx.app_challenge).toBeNull(); expect(tx.pkce_verifier).toHaveLength(43);
    expect(url.searchParams.get('response_type')).toBe('code'); expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('code_challenge')).toBe(codeChallengeS256(tx.pkce_verifier));
    expect(url.searchParams.get('nonce')).toBe(tx.nonce); expect(url.searchParams.get('scope')).toBe('openid profile email');
    expect(tx.expires_at.getTime()-Date.now()).toBeGreaterThan(590_000);
  });
  test.each(['login','bind'] as const)('web %s returns a fragment ticket, exchanges a session and rejects replay', async mode => {
    const verifier = randomOidcToken();
    const current = mode === 'bind' ? await guest() : null;
    const start = await app.inject({method:'POST',url:'/api/auth/oidc/web/start',headers:current ? headers(current.accessToken) : {},payload:{mode,origin:env.WEB_ORIGIN,appChallenge:codeChallengeS256(verifier)}});
    expect(start.statusCode,start.body).toBe(200);
    const u = new URL(start.json().authorizeUrl), state = u.searchParams.get('state')!;
    states.push(state);
    const code = randomOidcToken();
    providerCodes.set(code,{sub:`web-${mode}`,nonce:u.searchParams.get('nonce')!,challenge:u.searchParams.get('code_challenge')!});
    const cb = await app.inject(`/api/auth/oidc/callback?state=${state}&code=${code}`);
    expect(cb.statusCode).toBe(302);
    expect(cb.headers['cache-control']).toBe('no-store');
    const redirect = new URL(cb.headers.location!), fragment = new URLSearchParams(redirect.hash.slice(1));
    expect(redirect.origin).toBe(env.WEB_ORIGIN);
    expect(redirect.search).toBe('');
    expect(fragment.get('oidc_state')).toBe(state);
    expect(cb.headers.location).not.toMatch(/accessToken|refreshToken|libresudoku:/);
    const payload = {ticket:fragment.get('oidc_ticket'),appVerifier:verifier};
    const result = await app.inject({method:'POST',url:'/api/auth/oidc/web/exchange',payload});
    expect(result.statusCode,result.body).toBe(200);
    expect(result.json().user).toMatchObject({oidcLinked:true,isGuest:false});
    expect(result.json().refreshToken).toBeTruthy();
    if (current) expect(result.json().user.id).toBe(current.user.id);
    expect((await app.inject({method:'POST',url:'/api/auth/oidc/web/exchange',payload})).statusCode).toBe(401);
  });
  test('web start rejects foreign origins and unauthenticated binding', async () => {
    for (const origin of ['https://evil.test', env.WEB_ORIGIN + '.evil.test']) {
      expect((await app.inject({method:'POST',url:'/api/auth/oidc/web/start',payload:{origin,appChallenge:randomOidcToken()}})).statusCode).toBe(400);
    }
    expect((await app.inject({method:'POST',url:'/api/auth/oidc/web/start',payload:{origin:env.WEB_ORIGIN,mode:'bind',appChallenge:randomOidcToken()}})).statusCode).toBe(401);
  });
  test('web denial returns to the browser with the initiating state', async () => {
    const start = await app.inject({method:'POST',url:'/api/auth/oidc/web/start',payload:{origin:env.WEB_ORIGIN,appChallenge:randomOidcToken()}});
    const state = new URL(start.json().authorizeUrl).searchParams.get('state')!;
    states.push(state);
    const cb = await app.inject(`/api/auth/oidc/callback?state=${state}&error=access_denied`);
    expect(cb.headers.location).toBe(`${env.WEB_ORIGIN}/#oidc_error=OIDC_DENIED&oidc_state=${state}`);
  });
  test('mobile validates proof shape and requires a live app session for bind', async () => {
    for (const appChallenge of ['short','!'.repeat(43)]) expect((await app.inject({method:'POST',url:'/api/auth/oidc/mobile/start',payload:{appChallenge}})).statusCode).toBe(400);
    const b = {mode:'bind',appChallenge:randomOidcToken()};
    expect((await app.inject({method:'POST',url:'/api/auth/oidc/mobile/start',payload:b})).statusCode).toBe(401);
    expect((await app.inject({method:'POST',url:'/api/auth/oidc/mobile/start',headers:headers('invalid'),payload:b})).statusCode).toBe(401);
  });
  test.each([
    {issuer:'https://different.test'},
    {token_endpoint:'http://oidc.shudu.test/token'},
    {authorization_endpoint:'https://evil.test/authorize'},
    {jwks_uri:'https://evil.test/jwks'},
  ])('discovery rejects issuer mismatch and unsafe endpoints before redirect or exchange: %j', async override => {
    let count = 0;
    const isolated = await buildApp(pool,'discovery-only-test-secret-'.repeat(3),{rateLimit:false,oidcEnv:env,oidcFetch:async(_url, init)=>{
      count++; expect(init?.redirect).toBe('error');
      return json({issuer,authorization_endpoint:issuer+'/authorize',token_endpoint:issuer+'/token',jwks_uri:issuer+'/jwks',...override});
    }});
    try {
      const r = await isolated.inject({method:'POST',url:'/api/auth/oidc/mobile/start',payload:{appChallenge:randomOidcToken()}});
      expect(r.statusCode).toBe(400); expect(r.json().error).toBe('OIDC_UNAVAILABLE'); expect(count).toBe(1);
    } finally {await isolated.close();}
  });
  test('provider redirects fail closed', async () => {
    const isolated = await buildApp(pool,'redirect-only-test-secret-'.repeat(3),{rateLimit:false,oidcEnv:env,oidcFetch:async()=>Response.redirect('https://evil.test',302)});
    try {
      const r = await isolated.inject({method:'POST',url:'/api/auth/oidc/mobile/start',payload:{appChallenge:randomOidcToken()}});
      expect(r.statusCode).toBe(400); expect(r.json().error).toBe('OIDC_UNAVAILABLE');
    } finally {await isolated.close();}
  });
  test('pure browser callback completes identity login without exposing tokens', async () => {
    const start = await app.inject('/api/auth/oidc/start'), u = new URL(start.headers.location!), state = u.searchParams.get('state')!;
    states.push(state);
    const code = randomOidcToken();
    providerCodes.set(code,{sub:'browser-only',nonce:u.searchParams.get('nonce')!,challenge:u.searchParams.get('code_challenge')!});
    const r = await app.inject(`/api/auth/oidc/callback?code=${code}&state=${state}`);
    expect(r.statusCode).toBe(302); expect(r.headers.location).toBe(env.WEB_ORIGIN+'/');
    expect((await pool.query('SELECT user_id FROM oidc_identities WHERE issuer=$1 AND sub=$2',[issuer,'browser-only'])).rowCount).toBe(1);
  });
  test('JIT creates password-less account, hashes ticket, issues own session and supports me/refresh', async () => {
    const b = await begin(), cb = await callback(b,'jit-primary'), ticket = ticketFrom(cb.body);
    expect(cb.headers['content-type']).toContain('text/html'); expect(cb.headers['referrer-policy']).toBe('no-referrer');
    expect(cb.body).not.toContain('access_token');
    const stored = (await pool.query('SELECT * FROM oidc_handoffs WHERE ticket_hash=$1',[hashToken(ticket)])).rows[0];
    expect(stored.ticket_hash).not.toBe(ticket); expect(stored.device_name).toBe('Mock Android');
    expect(stored.expires_at.getTime()-stored.created_at.getTime()).toBe(60_000);
    const res = await exchange(ticket,b.verifier); expect(res.statusCode,res.body).toBe(200);
    const auth = res.json(); expect(auth.user).toMatchObject({username:null,displayName:'OIDC Player',isGuest:false,oidcLinked:true,hasPassword:false});
    expect(auth.expiresInSec).toBe(900); expect(auth.accessToken).toMatch(/^ey/);
    expect((await app.inject({url:'/api/v1/me',headers:headers(auth.accessToken)})).json().user).toEqual(auth.user);
    const refresh = await app.inject({method:'POST',url:'/api/v1/auth/refresh',payload:{refreshToken:auth.refreshToken}});
    expect(refresh.statusCode).toBe(200); expect(refresh.json().user).toEqual(auth.user);
    expect((await pool.query('SELECT games_completed FROM user_stats_summary WHERE user_id=$1',[auth.user.id])).rows[0].games_completed).toBe(0);
  });
  test('repeat/concurrent external login keeps same ID and edited display name', async () => {
    const a = await oidcLogin('repeat-player');
    await app.inject({method:'PATCH',url:'/api/v1/me',headers:headers(a.accessToken),payload:{displayName:'Locally edited'}});
    const repeated = await Promise.all([oidcLogin('repeat-player'),oidcLogin('repeat-player')]);
    for (const r of repeated) {expect(r.user.id).toBe(a.user.id); expect(r.user.displayName).toBe('Locally edited');}
    const jit = await Promise.all([oidcLogin('racing-jit'),oidcLogin('racing-jit')]);
    expect(jit[0].user.id).toBe(jit[1].user.id);
  });
  test('guest bind preserves user ID, cloud save, scores and locally chosen name', async () => {
    const g = await guest();
    expect(g.user).toMatchObject({oidcLinked:false,hasPassword:false,isGuest:true});
    await app.inject({method:'PUT',url:'/api/v1/sync/snapshot',headers:headers(g.accessToken),payload:{baseRevision:0,schemaVersion:1,payload:{savedGames:[7]},checksum:'preserved'}});
    await app.inject({method:'POST',url:'/api/v1/scores',headers:headers(g.accessToken),payload:{boardHash:'oidc-bind-board',gameType:'Default9x9',difficulty:'Easy',durationMs:12000}});
    const b = await begin({mode:'bind',token:g.accessToken}), cb = await callback(b,'bound-player');
    const r = await exchange(ticketFrom(cb.body),b.verifier); expect(r.statusCode,r.body).toBe(200);
    expect(r.json().user).toMatchObject({id:g.user.id,displayName:'Keep My Name',isGuest:false,oidcLinked:true,hasPassword:false});
    expect((await app.inject({url:'/api/v1/sync/snapshot',headers:headers(r.json().accessToken)})).json().payload).toEqual({savedGames:[7]});
    expect((await pool.query('SELECT count(*)::int AS n FROM game_scores WHERE user_id=$1',[g.user.id])).rows[0].n).toBe(1);
    // Binding the same pair again is idempotent.
    const again = await begin({mode:'bind',token:g.accessToken});
    expect((await callback(again,'bound-player')).body).toContain('ticket=');
  });
  test('external identity cannot be bound to another account', async () => {
    await oidcLogin('taken-identity'); const g = await guest(), b = await begin({mode:'bind',token:g.accessToken});
    expect((await callback(b,'taken-identity')).body).toContain('error=OIDC_IDENTITY_TAKEN');
    expect((await app.inject({url:'/api/v1/me',headers:headers(g.accessToken)})).json().user.isGuest).toBe(true);
  });
  test('account cannot replace its existing external identity', async () => {
    const a = await oidcLogin('one-identity-only'), b = await begin({mode:'bind',token:a.accessToken});
    expect((await callback(b,'different-identity')).body).toContain('error=OIDC_IDENTITY_EXISTS');
  });
  test('password accounts retain login/password flags when linked; all existing auth responses include flags', async () => {
    const username = `oidc_${run.replaceAll('-','').slice(0,12)}_pwd`, password = 'mock-local-password';
    const registered = await app.inject({method:'POST',url:'/api/v1/auth/register',payload:{username,password}});
    expect(registered.statusCode).toBe(201); const a = registered.json(); registeredIds.push(a.user.id);
    expect(a.user).toMatchObject({oidcLinked:false,hasPassword:true});
    const b = await begin({mode:'bind',token:a.accessToken}), cb = await callback(b,'password-linked');
    expect((await exchange(ticketFrom(cb.body),b.verifier)).json().user).toMatchObject({oidcLinked:true,hasPassword:true,id:a.user.id});
    const login = await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{username,password}});
    expect(login.statusCode).toBe(200); expect(login.json().user).toMatchObject({oidcLinked:true,hasPassword:true});
    const g = await guest();
    const bind = await app.inject({method:'POST',url:'/api/v1/auth/bind',headers:headers(g.accessToken),payload:{username:username+'_g',password}});
    expect(bind.statusCode).toBe(200); expect(bind.json().user).toMatchObject({oidcLinked:false,hasPassword:true,isGuest:false});
  });
  test('expired/replayed/malformed transaction state is rejected', async () => {
    const b = await begin(); await pool.query("UPDATE oidc_transactions SET expires_at=NOW()-INTERVAL '1 second' WHERE state=$1",[b.state]);
    expect((await callback(b,'expired-state')).body).toContain('error=OIDC_STATE');
    expect((await callback(b,'expired-state')).body).toContain('error=OIDC_STATE');
    expect((await app.inject('/api/auth/oidc/callback?state=malformed&code=x')).body).toContain('error=OIDC_STATE');
    const live = await begin(); await callback(live,'replayed-state');
    expect((await callback(live,'replayed-state')).body).toContain('error=OIDC_STATE');
  });
  test('provider denial consumes state and returns safe mobile error page', async () => {
    const b = await begin(), r = await app.inject(`/api/auth/oidc/callback?state=${b.state}&error=access_denied&error_description=secret`);
    expect(r.body).toContain('error=OIDC_DENIED'); expect(r.body).not.toContain('description');
    expect((await pool.query('SELECT 1 FROM oidc_transactions WHERE state=$1',[b.state])).rowCount).toBe(0);
  });
  test.each([
    {access:{aud:'other-api'}}, {access:{iss:'https://wrong.test'}}, {access:{sub:''}}, {access:{exp:1}},
    {id:{aud:'other-client'}}, {id:{nonce:'wrong-nonce'}}, {id:{sub:'different-subject'}}, {id:{exp:1}},
    {algorithm:'HS256' as const}, {algorithm:'none' as const}, {badSignature:true},
  ])('rejects forged or invalid provider tokens: %j', async overrides => {
    const b = await begin(), r = await callback(b,randomUUID(),overrides);
    expect(r.body).toContain('error=OIDC_'); expect(r.body).not.toContain('ticket=');
  });
  test('expired handoff and replay are rejected; concurrent exchanges issue exactly one session', async () => {
    const b = await begin(), ticket = ticketFrom((await callback(b,'ticket-expired')).body);
    await pool.query("UPDATE oidc_handoffs SET expires_at=NOW()-INTERVAL '1 second' WHERE ticket_hash=$1",[hashToken(ticket)]);
    expect((await exchange(ticket,b.verifier)).statusCode).toBe(401);
    const live = await begin(), t = ticketFrom((await callback(live,'ticket-race')).body);
    const results = await Promise.all([exchange(t,live.verifier),exchange(t,live.verifier)]);
    expect(results.map(r=>r.statusCode).sort()).toEqual([200,401]);
    expect((await exchange(t,live.verifier)).statusCode).toBe(401);
  });
  test('wrong app verifier burns the single-use ticket and never issues session', async () => {
    const b = await begin(), t = ticketFrom((await callback(b,'ticket-bad-proof')).body);
    expect((await exchange(t,randomOidcToken())).statusCode).toBe(401);
    expect((await exchange(t,b.verifier)).statusCode).toBe(401);
  });
  test('password-less accounts reject local login cleanly with 401', async () => {
    const a = await oidcLogin('password-less');
    // A legacy username can exist without a hash; never pass NULL to argon2.
    const name = `oidc_${run.replaceAll('-','').slice(0,12)}`;
    await pool.query('UPDATE users SET username=$2 WHERE id=$1',[a.user.id,name]);
    const r = await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{username:name,password:'anything'}});
    expect(r.statusCode,r.body).toBe(401); expect(r.json().error).toBe('invalid_credentials');
  });
  test('all provider HTTP requests disallow redirects and secrets stay out of real Fastify logs', async () => {
    expect(fetches.some(f=>f.url.endsWith('/jwks'))).toBe(true);
    for (const f of fetches) expect(f.redirect).toBe('error');
    const b = await begin();
    await app.inject(`/api/auth/oidc/callback?state=${b.state}&code=never-log-code&session_state=never-log-session&ticket=never-log-ticket&login_code=never-log-login`);
    const output = logs.join('');
    for (const secret of [b.state,b.nonce,env.OIDC_CLIENT_SECRET,'never-log-code','never-log-session','never-log-ticket','never-log-login']) expect(output).not.toContain(secret);
    // Exercise serializer even though automatic request logging is disabled.
    app.log.info({req:{method:'GET',url:'/api/auth/oidc/callback?ticket=never-log-serialized&code=never-log-serialized'}});
    expect(logs.join('')).not.toContain('never-log-serialized');
  });
  test('invalid startup configuration logs only key names and disables quietly when absent', async () => {
    const partial = await buildApp(pool,'config-only-test-secret-'.repeat(3),{oidcEnv:{OIDC_CLIENT_SECRET:'do-not-log-config-secret'},logger:{stream:logStream}});
    try {expect((await partial.inject('/api/auth/oidc/status')).json()).toEqual({enabled:false,webEnabled:false});}
    finally {await partial.close();}
    expect(logs.join('')).toContain('OIDC_CLIENT_ID'); expect(logs.join('')).not.toContain('do-not-log-config-secret');
  });
});
