// Read-only HTTP API next to the keeper. Nothing here signs or moves funds.
//
//   GET /api/health            keeper liveness: last pass and its age, last vote
//   GET /api/markets           every market as the chain has it (cached PEAK_API_CACHE_SECS)
//   GET /api/log?limit=N       the keeper's newest N log lines (votes, fills, audits)
//   GET /api/audit?appId=X     accepted hourly counts against SteamCharts' own record
//
// Env: SOLANA_RPC_URL, PEAK_LOG_FILE, PEAK_API_PORT, PEAK_API_CACHE_SECS, PEAK_TICK_SECS (health: a pass older than 3 ticks is not ok).

import http from 'node:http';
import fs from 'node:fs';
import { Keypair } from '@solana/web3.js';
import { connect, readMarkets, readConfig } from './chain.mjs';

const need = (k) => {
  const v = process.env[k];
  if (!v) throw new Error(`set ${k} (see .env.example)`);
  return v;
};
const LOG = need('PEAK_LOG_FILE');
const PORT = Number(need('PEAK_API_PORT'));
const CACHE_MS = Number(need('PEAK_API_CACHE_SECS')) * 1000;
const TICK_SECS = Number(need('PEAK_TICK_SECS'));
const { program } = connect(need('SOLANA_RPC_URL'), Keypair.generate()); // read-only: a throwaway signer that never signs

/** The newest `limit` parsed lines of the keeper log, newest last. Reads only the file's tail. */
export function tail(file, limit) {
  if (!fs.existsSync(file)) return [];
  const size = fs.statSync(file).size;
  const want = Math.min(size, limit * 600 + 4096);
  const fd = fs.openSync(file, 'r');
  const buf = Buffer.alloc(want);
  fs.readSync(fd, buf, 0, want, size - want);
  fs.closeSync(fd);
  const lines = buf.toString('utf8').split('\n').filter(Boolean);
  if (want < size) lines.shift(); // first line may be cut
  return lines.slice(-limit).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
}

let cache = { at: 0, body: null };
async function markets() {
  if (Date.now() - cache.at < CACHE_MS && cache.body) return cache.body;
  const [config, ms] = await Promise.all([readConfig(program), readMarkets(program)]);
  const body = {
    programId: program.programId.toBase58(),
    collateralMint: config?.collateralMint.toBase58() ?? null,
    minSamples: config?.params.minSamples ?? null,
    markets: ms.map((m) => ({
      appId: m.appId,
      address: m.address.toBase58(),
      samples: m.count,
      lastHour: Number(m.lastHour),
      lastSample: Number(m.lastAccepted),
      index: Number(m.index),
      target: Number(m.projected),
      held: Number(m.held),
      oiLong: Number(m.oiLong) / 1e6,
      oiShort: Number(m.oiShort) / 1e6,
      pending: Number(m.pendingNotional) / 1e6,
      tradable: Number(m.index) > 0 && Number(m.held) === 0,
    })),
  };
  cache = { at: Date.now(), body };
  return body;
}

function send(res, code, body) {
  res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (req.method !== 'GET') return send(res, 405, { error: 'read-only' });
    if (url.pathname === '/api/health') {
      const lines = tail(LOG, 400);
      const lastPass = lines.findLast((l) => l.event === 'pass');
      const lastVote = lines.findLast((l) => l.event === 'vote');
      const lastAccepted = lines.findLast((l) => l.event === 'hour-accepted');
      const passAgeSecs = lastPass ? Math.round((Date.now() - Date.parse(lastPass.at)) / 1000) : null;
      return send(res, 200, {
        ok: passAgeSecs != null && passAgeSecs < 3 * TICK_SECS,
        lastPass: lastPass?.at ?? null, passAgeSecs, lastVote: lastVote?.at ?? null, lastAcceptedHour: lastAccepted?.hour ?? null,
      });
    }
    if (url.pathname === '/api/markets') return send(res, 200, await markets());
    if (url.pathname === '/api/log') {
      const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 100, 1), 1000);
      return send(res, 200, tail(LOG, limit));
    }
    if (url.pathname === '/api/audit') {
      const appId = Number(url.searchParams.get('appId'));
      const rows = tail(LOG, 5000).filter((l) => l.event === 'audit' && (!appId || l.appId === appId));
      return send(res, 200, rows);
    }
    return send(res, 404, { error: 'not found' });
  } catch (e) {
    return send(res, 502, { error: String(e?.message ?? e).slice(0, 200) });
  }
});

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  server.listen(PORT, () => console.log(JSON.stringify({ event: 'api-started', port: PORT })));
}
