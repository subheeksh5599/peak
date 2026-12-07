// scripts/serve.mjs: static files from a temp root, /api proxied to a stub upstream.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createWebServer } from '../../scripts/serve.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'peak-serve-'));
const root = path.join(tmp, 'web');
fs.mkdirSync(path.join(root, 'app', 'assets'), { recursive: true });
fs.writeFileSync(path.join(root, 'index.html'), '<h1>landing</h1>');
fs.writeFileSync(path.join(root, 'app', 'index.html'), '<div id="root"></div>');
fs.writeFileSync(path.join(root, 'app', 'assets', 'x.js'), 'export {}');
fs.writeFileSync(path.join(tmp, 'secret.txt'), 'outside the root');
fs.mkdirSync(path.join(tmp, 'web-private'));
fs.writeFileSync(path.join(tmp, 'web-private', 'key.txt'), 'sibling with the same prefix');

const listen = (server) => new Promise((r) => server.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${server.address().port}`)));

// Upstream stubs: echo what they received so the test can check the forwarding.
const seen = [];
const upstream = (name) => http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    seen.push({ name, method: req.method, url: req.url, body, xff: req.headers['x-forwarded-for'], type: req.headers['content-type'] });
    res.writeHead(name === 'faucet' ? 429 : 200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ from: name }));
  });
});
const apiUp = upstream('api');
const faucetUp = upstream('faucet');
let base; let web;

test.before(async () => {
  const api = await listen(apiUp);
  const faucet = await listen(faucetUp);
  web = createWebServer({ root, api, faucet });
  base = await listen(web);
});
test.after(() => {
  for (const s of [web, apiUp, faucetUp]) { s.close(); s.closeAllConnections(); }
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** A raw GET that keeps the path exactly as written (fetch would normalise `..`). */
const raw = (p) => new Promise((resolve, reject) => {
  const u = new URL(base);
  http.get({ host: u.hostname, port: u.port, path: p }, (res) => {
    let b = '';
    res.on('data', (c) => (b += c));
    res.on('end', () => resolve({ code: res.statusCode, body: b, headers: res.headers }));
  }).on('error', reject);
});

test('/ serves the landing page as html', async () => {
  const r = await raw('/');
  assert.equal(r.code, 200);
  assert.equal(r.headers['content-type'], 'text/html; charset=utf-8');
  assert.equal(r.body, '<h1>landing</h1>');
});

test('/app redirects to /app/, which serves the console', async () => {
  const r = await raw('/app');
  assert.equal(r.code, 301);
  assert.equal(r.headers.location, '/app/');
  assert.equal((await raw('/app/')).body, '<div id="root"></div>');
  assert.equal((await raw('/app/assets/x.js')).headers['content-type'], 'text/javascript');
});

test('unknown files are 404', async () => {
  const r = await raw('/nope.html');
  assert.equal(r.code, 404);
  assert.equal(r.body, 'not found');
});

test('path traversal out of the root is 403', async () => {
  for (const p of ['/..%2fsecret.txt', '/app/..%2f..%2fsecret.txt', '/%2e%2e%2fsecret.txt']) {
    const r = await raw(p);
    assert.equal(r.code, 403, p);
    assert.doesNotMatch(r.body, /outside/);
  }
});

test('a sibling directory sharing the root prefix is not served', async () => {
  const r = await raw('/..%2fweb-private%2fkey.txt');
  assert.equal(r.code, 403);
  assert.doesNotMatch(r.body, /sibling/);
});

test('a malformed escape is a 400, and the server keeps serving', async () => {
  assert.equal((await raw('/%E0%A4%A')).code, 400);
  assert.equal((await raw('/')).code, 200);
});

test('/api/* is forwarded to the API with query, client address and status', async () => {
  const r = await fetch(`${base}/api/markets?x=1`);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await r.json(), { from: 'api' });
  const last = seen.at(-1);
  assert.deepEqual([last.name, last.method, last.url], ['api', 'GET', '/api/markets?x=1']);
  assert.match(last.xff, /127\.0\.0\.1/);
});

test('/api/faucet POST goes to the faucet with its body; upstream status passes through', async () => {
  const r = await fetch(`${base}/api/faucet`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"wallet":"W"}' });
  assert.equal(r.status, 429);
  assert.deepEqual(await r.json(), { from: 'faucet' });
  const last = seen.at(-1);
  assert.deepEqual([last.name, last.method, last.body, last.type], ['faucet', 'POST', '{"wallet":"W"}', 'application/json']);
});

test('an unreachable upstream is a 502', async () => {
  const dead = createWebServer({ root, api: 'http://127.0.0.1:1', faucet: 'http://127.0.0.1:1' });
  const b = await listen(dead);
  try {
    const r = await fetch(`${b}/api/health`);
    assert.equal(r.status, 502);
    assert.match((await r.json()).error, /upstream unreachable/);
  } finally { dead.close(); dead.closeAllConnections(); }
});
