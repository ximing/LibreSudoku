import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import pg from 'pg';
import { buildApp } from '../src/app.js';

let root: string, app: Awaited<ReturnType<typeof buildApp>>;
const pool = new pg.Pool();
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'libresudoku-web-'));
  await mkdir(join(root, 'assets'));
  await writeFile(join(root, 'index.html'), '<html><title>LibreSudoku</title></html>');
  await writeFile(join(root, 'assets', 'app-test.js'), 'console.log("web");');
  await writeFile(join(root, '.env'), 'SHOULD_NOT_BE_SERVED');
  app = await buildApp(pool, 'web-serving-test-secret-'.repeat(3), { webRoot: root, oidcEnv: {}, rateLimit: false });
});
afterAll(async () => { await app?.close(); await pool.end(); if (root) await rm(root, {recursive:true,force:true}); });

test('serves web HTML and hashed assets with appropriate caching and MIME types', async () => {
  const html = await app.inject('/');
  expect(html.statusCode).toBe(200);
  expect(html.headers['content-type']).toContain('text/html');
  expect(html.headers['cache-control']).toBe('no-cache');
  expect(html.body).toContain('LibreSudoku');
  const asset = await app.inject('/assets/app-test.js');
  expect(asset.statusCode).toBe(200);
  expect(asset.headers['content-type']).toContain('javascript');
  expect(asset.headers['cache-control']).toContain('immutable');
  expect((await app.inject({method:'HEAD',url:'/'})).body).toBe('');
});
test('keeps API routes and API errors separate from static files', async () => {
  expect((await app.inject('/api/auth/oidc/status')).json()).toEqual({enabled:false,webEnabled:false});
  expect((await app.inject('/api/v1/me')).statusCode).toBe(401);
  for (const url of ['/api/missing', '/assets/missing.js', '/.env', '/%2e%2e/package.json']) {
    const response = await app.inject(url);
    expect(response.statusCode).toBeGreaterThanOrEqual(400);
    expect(response.body).not.toContain('SHOULD_NOT_BE_SERVED');
    expect(response.headers['cache-control']).toBe('no-store');
  }
});
