// Serves the whole site (web/: landing at /, console at /app/) and forwards
// /api/* to the keeper's read API and /api/faucet to the faucet. Used for
// local checks and on any box that runs Node; static hosts use the rewrites
// in vercel.json instead.
//
// Env: PEAK_WEB_PORT, PEAK_API_ORIGIN, PEAK_FAUCET_ORIGIN.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const need = (k) => {
  const v = process.env[k];
  if (!v) throw new Error(`set ${k}`);
  return v;
};
const ROOT = path.resolve(new URL('../web', import.meta.url).pathname);
const PORT = Number(need('PEAK_WEB_PORT'));
const API = need('PEAK_API_ORIGIN');
const FAUCET = need('PEAK_FAUCET_ORIGIN');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json', '.wasm': 'application/wasm', '.riv': 'application/octet-stream', '.ico': 'image/x-icon', '.mp4': 'video/mp4' };

async function proxy(req, res, origin) {
  const body = req.method === 'POST' ? await new Promise((r) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => r(b)); }) : undefined;
  try {
    const up = await fetch(origin + req.url, {
      method: req.method,
      headers: { 'content-type': req.headers['content-type'] ?? 'application/json', 'x-forwarded-for': req.socket.remoteAddress },
      body,
    });
    res.writeHead(up.status, { 'content-type': up.headers.get('content-type') ?? 'application/json', 'cache-control': 'no-store' });
    res.end(Buffer.from(await up.arrayBuffer()));
  } catch (e) {
    res.writeHead(502, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: `upstream unreachable: ${e.message}` }));
  }
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/faucet') return proxy(req, res, FAUCET);
  if (url.pathname.startsWith('/api/')) return proxy(req, res, API);
  if (url.pathname === '/app') { res.writeHead(301, { location: '/app/' }); return res.end(); }
  let file = path.join(ROOT, decodeURIComponent(url.pathname));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file)) {
    res.writeHead(404, { 'content-type': 'text/plain' });
    return res.end('not found');
  }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(JSON.stringify({ event: 'web-started', port: PORT, root: ROOT })));
