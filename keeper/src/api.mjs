// Read-only HTTP API next to the keeper. Nothing here signs or moves funds.
//
//   GET /api/health                 keeper liveness: last pass and its age, last vote
//   GET /api/config                 program, collateral mint, every risk parameter
//   GET /api/markets                every market: index, drift target, mark price, open interest
//   GET /api/pool                   vault, traders' collateral, reserve, pool value, LP share price
//   GET /api/positions?owner=<key>  a wallet's positions with mark, equity and liquidation price
//   GET /api/history?appId=<id>     accepted hourly counts with the index after each
//   GET /api/log?limit=N            the keeper's newest N log lines (votes, fills, audits)
//   GET /api/audit?appId=<id>       accepted hourly counts against SteamCharts' own record
//
// Money values are strings in base units (6 decimals) so nothing loses
// precision in JSON. Prices are player counts with 6 decimals.
//
// Env: SOLANA_RPC_URL, PEAK_LOG_FILE, PEAK_API_PORT, PEAK_BIND_HOST, PEAK_API_CACHE_SECS,
// PEAK_TICK_SECS (health: a pass older than 3 ticks is not ok), PEAK_DEPLOY_FILE (optional: game names).

import http from 'node:http';
import fs from 'node:fs';
import { Keypair, PublicKey } from '@solana/web3.js';
import { connect, readMarkets, readConfig, readPositions, vaultPda, lpMintPda, statusName, sideName } from './chain.mjs';
import { mark, accrue, health, poolValue, big, skew } from './math.mjs';

const need = (k) => {
  const v = process.env[k];
  if (!v) throw new Error(`set ${k} (see .env.example)`);
  return v;
};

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

/** Every line of the log matching `pred`, read in full (the log grows ~100 KB a day). */
export function scan(file, pred) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').flatMap((l) => {
    if (!l) return [];
    try { const o = JSON.parse(l); return pred(o) ? [o] : []; } catch { return []; }
  });
}

const s = (x) => big(x).toString();

export function paramsOut(p) {
  const out = {};
  for (const [k, v] of Object.entries(p)) {
    if (k === 'keepers') out.keepers = v.slice(0, p.keeperCount).map((x) => x.toBase58());
    else out[k] = typeof v === 'number' ? v : s(v);
  }
  return out;
}

export function marketOut(m, p, now, listing = new Map()) {
  const live = accrue(m, p, now);
  const tradable = big(m.index) > 0n && big(m.held) === 0n && now - Number(m.indexTs) <= Number(p.maxStalenessSecs);
  const l = listing.get(m.appId);
  return {
    appId: m.appId,
    name: l?.name ?? `Steam app ${m.appId}`,
    free: l?.free ?? null,
    listedTx: l?.tx ?? null,
    address: m.address.toBase58(),
    samples: m.count,
    lastHour: Number(m.lastHour),
    lastSample: Number(m.lastAccepted),
    held: Number(m.held),
    index: Number(m.index),
    target: Number(m.projected),
    mark: big(m.index) > 0n ? s(mark(m, p)) : null,
    skew: s(skew(m)),
    oiLong: s(m.oiLong),
    oiShort: s(m.oiShort),
    pending: s(m.pendingNotional),
    oiCap: s(big(m.index) * big(p.oiPerPlayer)),
    cumDrift: s(live.cumDrift),
    tradable,
    status: big(m.index) === 0n ? `warming up: ${m.count}/${p.minSamples} hours` : big(m.held) > 0n ? 'paused: a jump is waiting for the next hour' : tradable ? 'open' : 'stale',
  };
}

function send(res, code, body) {
  res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

/**
 * The API over a given log file and chain connection. `program`/`connection` are only
 * touched by the chain-backed routes, so the log routes work with stubs in tests.
 */
export function createApi({ log: LOG, cacheMs: CACHE_MS, tickSecs: TICK_SECS, listing = new Map(), connection, program }) {
  const cached = new Map();
  async function memo(key, fn) {
    const hit = cached.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.body;
    const body = await fn();
    cached.set(key, { at: Date.now(), body });
    return body;
  }

  async function chainNow() {
    return connection.getBlockTime(await connection.getSlot('confirmed'));
  }

  async function state() {
    return memo('state', async () => {
      const [config, markets, now] = await Promise.all([readConfig(program), readMarkets(program), chainNow()]);
      if (!config) throw new Error('PEAK is not initialised on this cluster');
      return { config, markets, now };
    });
  }

  const routes = {
    async '/api/health'() {
      const lines = tail(LOG, 400);
      const lastPass = lines.findLast((l) => l.event === 'pass');
      const lastVote = lines.findLast((l) => l.event === 'vote');
      const lastAccepted = lines.findLast((l) => l.event === 'hour-accepted');
      const passAgeSecs = lastPass ? Math.round((Date.now() - Date.parse(lastPass.at)) / 1000) : null;
      return {
        ok: passAgeSecs != null && passAgeSecs < 3 * TICK_SECS,
        lastPass: lastPass?.at ?? null, passAgeSecs, lastVote: lastVote?.at ?? null, lastAcceptedHour: lastAccepted?.hour ?? null,
      };
    },
    async '/api/config'() {
      const { config } = await state();
      return {
        programId: program.programId.toBase58(),
        admin: config.admin.toBase58(),
        collateralMint: config.collateralMint.toBase58(),
        lpMint: config.lpMint.toBase58(),
        vault: config.vault.toBase58(),
        marketCount: config.marketCount,
        params: paramsOut(config.params),
      };
    },
    async '/api/markets'() {
      const { config, markets, now } = await state();
      return { chainTime: now, markets: markets.map((m) => marketOut(m, config.params, now, listing)) };
    },
    async '/api/pool'() {
      const { config, markets } = await state();
      const [vault, lp] = await Promise.all([
        connection.getTokenAccountBalance(vaultPda()),
        connection.getTokenSupply(lpMintPda()),
      ]);
      const value = poolValue(config, vault.value.amount, markets);
      const supply = big(lp.value.amount);
      const free = big(vault.value.amount) - big(config.totalCollateral) - big(config.totalReserved);
      return {
        vault: vault.value.amount,
        tradersCollateral: s(config.totalCollateral),
        reserved: s(config.totalReserved),
        free: (free > 0n ? free : 0n).toString(),
        poolValue: value.toString(),
        lpSupply: supply.toString(),
        sharePrice: supply > 0n ? (Number((value * 1_000_000n) / supply) / 1e6).toString() : null,
      };
    },
    async '/api/positions'(q) {
      const owner = new PublicKey(q.get('owner') ?? '');
      const { config, markets, now } = await state();
      const byAddr = new Map(markets.map((m) => [m.address.toBase58(), m]));
      const mine = (await readPositions(program)).filter((x) => x.owner.equals(owner));
      return mine.map((pos) => {
        const m = byAddr.get(pos.market.toBase58());
        const status = statusName(pos.status);
        const base = {
          address: pos.address.toBase58(), appId: m?.appId ?? null, id: s(pos.id), side: sideName(pos.side), status,
          collateral: s(pos.collateral), size: s(pos.notional), reserve: s(pos.reserve), afterHour: Number(pos.afterHour),
          waitingForHour: status === 'open' ? null : Number(pos.afterHour) + 1, entryPrice: status === 'pending' ? null : s(pos.entryPrice),
        };
        if (status === 'pending' || !m || big(m.index) === 0n) return base;
        const h = health({ ...pos, side: sideName(pos.side) }, m, config.params, now);
        return {
          ...base, mark: s(h.price), pnl: s(h.pnl), drift: s(h.drift), funding: s(h.funding), equity: s(h.equity),
          maintenance: s(h.maintenance), liquidationPrice: s(h.liquidationPrice), liquidatable: h.liquidatable,
        };
      });
    },
    async '/api/history'(q) {
      const appId = Number(q.get('appId'));
      if (!appId) throw new Error('appId is required');
      return scan(LOG, (l) => (l.event === 'hour-accepted' || l.event === 'hour-held') && l.appId === appId)
        .map((l) => ({ hour: l.hour, at: l.at, sample: l.sample, held: l.held, index: l.index, target: l.target, samples: l.samples, accepted: l.event === 'hour-accepted' }));
    },
    async '/api/log'(q) {
      const limit = Math.min(Math.max(Number(q.get('limit')) || 100, 1), 1000);
      return tail(LOG, limit).filter((l) => l.event !== 'pass');
    },
    async '/api/audit'(q) {
      const appId = Number(q.get('appId'));
      return scan(LOG, (l) => l.event === 'audit' && (!appId || l.appId === appId));
    },
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'OPTIONS') return send(res, 204, null);
    if (req.method !== 'GET') return send(res, 405, { error: 'read-only' });
    const route = routes[url.pathname];
    if (!route) return send(res, 404, { error: 'not found' });
    try {
      return send(res, 200, await route(url.searchParams));
    } catch (e) {
      const msg = String(e?.message ?? e).slice(0, 200);
      return send(res, /required|Invalid public key|Non-base58/i.test(msg) ? 400 : 502, { error: msg });
    }
  });
  return { server, routes };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const PORT = Number(need('PEAK_API_PORT'));
  // Game names and listing facts written by scripts/setup.mjs (deploy/<cluster>.json).
  const DEPLOY = process.env.PEAK_DEPLOY_FILE && fs.existsSync(process.env.PEAK_DEPLOY_FILE)
    ? JSON.parse(fs.readFileSync(process.env.PEAK_DEPLOY_FILE, 'utf8'))
    : { markets: [] };
  const { connection, program } = connect(need('SOLANA_RPC_URL'), Keypair.generate()); // read-only: a throwaway signer that never signs
  const { server } = createApi({
    log: need('PEAK_LOG_FILE'),
    cacheMs: Number(need('PEAK_API_CACHE_SECS')) * 1000,
    tickSecs: Number(need('PEAK_TICK_SECS')),
    listing: new Map((DEPLOY.markets ?? []).map((m) => [m.appId, m])),
    connection, program,
  });
  const HOST = process.env.PEAK_BIND_HOST || '0.0.0.0';
  server.listen(PORT, HOST, () => console.log(JSON.stringify({ event: 'api-started', host: HOST, port: PORT })));
}
