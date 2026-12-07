// Test-USDC faucet for devnet. The only process that writes on a user's
// request, so it is narrow: one key that holds just the test mint's
// authority (not the admin key), fixed amounts, and limits per wallet, per
// address and per day, kept in a state file so restarts do not reset them.
//
//   POST /api/faucet  {"wallet":"<base58>"}
//     -> mints PEAK_FAUCET_USDC test USDC to the wallet's token account, and
//        sends PEAK_FAUCET_SOL for fees when the wallet holds less than that
//   GET  /api/faucet  -> amounts, limits and what is left today
//
// Env: SOLANA_RPC_URL, PEAK_FAUCET_KEY, PEAK_FAUCET_PORT, PEAK_FAUCET_USDC,
// PEAK_FAUCET_SOL, PEAK_FAUCET_DAILY_SOL, PEAK_FAUCET_PER_IP_PER_DAY,
// PEAK_FAUCET_STATE, PEAK_TRUST_PROXY (1 when behind a reverse proxy that sets X-Forwarded-For),
// PEAK_BIND_HOST (interface to listen on, default 0.0.0.0).

import http from 'node:http';
import fs from 'node:fs';
import { LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from '@solana/web3.js';
import { getOrCreateAssociatedTokenAccount, mintTo, getMint } from '@solana/spl-token';
import { connect, loadKeypair, readConfig } from './chain.mjs';

const need = (k) => {
  const v = process.env[k];
  if (v == null || v === '') throw new Error(`set ${k} (see .env.example)`);
  return v;
};
const DAY = 86_400_000;

/** Limit bookkeeping, pure so it can be tested: may this wallet/ip claim at `now`? */
export function decide(state, { wallet, ip, now, perIp, dailySol, solWanted }) {
  const day = Math.floor(now / DAY);
  if (state.day !== day) {
    state.day = day; state.solSent = 0; state.ips = {};
    // A wallet's 24-hour lock is all that is kept across days; drop expired ones so the file stays small.
    for (const [w, t] of Object.entries(state.wallets)) if (now - t >= DAY) delete state.wallets[w];
  }
  const last = state.wallets[wallet];
  if (last && now - last < DAY) return { ok: false, reason: 'this wallet already claimed in the last 24 hours', retryAt: last + DAY };
  if ((state.ips[ip] ?? 0) >= perIp) return { ok: false, reason: 'too many claims from this address today' };
  const sendSol = solWanted > 0 && state.solSent + solWanted <= dailySol;
  return { ok: true, sendSol };
}

export function record(state, { wallet, ip, now, sol }) {
  state.wallets[wallet] = now;
  state.ips[ip] = (state.ips[ip] ?? 0) + 1;
  state.solSent += sol;
}

/**
 * The address a claim counts against. Behind the proxy (trustProxy) it is the
 * LAST X-Forwarded-For entry: the one the proxy itself appended. Earlier
 * entries come from the client and can say anything.
 */
export function clientIp(headers, remoteAddress, trustProxy) {
  if (trustProxy) {
    const xff = String(headers?.['x-forwarded-for'] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    if (xff.length) return xff.at(-1);
  }
  return remoteAddress ?? 'unknown';
}

/**
 * The key per-address limits count against. IPv4 as is; IPv6 by its /64,
 * because one ordinary connection is handed a whole /64 and can pick a fresh
 * address from it for every claim.
 */
export function ipBucket(ip) {
  const s = String(ip ?? '').trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/%.*$/, '');
  const v4 = s.match(/^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (v4) return v4[1];
  if (!s.includes(':')) return s || 'unknown';
  const [head, tail = ''] = s.split('::');
  const h = head ? head.split(':') : [];
  const t = s.includes('::') && tail ? tail.split(':') : [];
  const full = s.includes('::') ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : h;
  return full.slice(0, 4).map((x) => (x || '0').replace(/^0+(?=.)/, '')).join(':') + '::/64';
}

/**
 * Runs jobs one at a time, refusing new ones once `max` are waiting, so a burst
 * of requests against a slow RPC cannot pile up without bound.
 */
export function makeQueue(max) {
  let tail = Promise.resolve();
  let waiting = 0;
  return (job) => {
    if (waiting >= max) return Promise.reject(Object.assign(new Error('the faucet is busy, try again in a minute'), { code: 503 }));
    waiting++;
    const run = tail.then(job).finally(() => { waiting--; });
    tail = run.catch(() => {});
    return run;
  };
}

/** Write the state file whole or not at all: a crash mid-write must not leave JSON the next start cannot parse. */
export function saveState(file, state) {
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state));
  fs.renameSync(tmp, file);
}

/**
 * One claim, with the chain effects passed in. The limits are recorded as soon
 * as the test USDC is minted, before the optional SOL transfer: a failed SOL
 * send must not leave the wallet free to mint again.
 */
export async function runClaim(state, { wallet, ip, now, perIp, dailySol, solWanted, sol }, { mintUsdc, sendSol, save }) {
  const d = decide(state, { wallet, ip, now, perIp, dailySol, solWanted });
  if (!d.ok) throw Object.assign(new Error(d.reason), { code: 429, retryAt: d.retryAt });
  const minted = await mintUsdc();
  record(state, { wallet, ip, now, sol: 0 });
  save();
  let solTx = null;
  let solError = null;
  if (d.sendSol) {
    try {
      solTx = await sendSol();
      state.solSent += sol;
      save();
    } catch (e) {
      solError = String(e?.message ?? e).slice(0, 200);
    }
  }
  return { ...minted, sol: solTx ? sol : 0, solTx, solError };
}

function main() {
  const faucet = loadKeypair(need('PEAK_FAUCET_KEY'));
  const { connection, program } = connect(need('SOLANA_RPC_URL'), faucet);
  const PORT = Number(need('PEAK_FAUCET_PORT'));
  const USDC = BigInt(Math.round(Number(need('PEAK_FAUCET_USDC')) * 1e6));
  const SOL = Number(need('PEAK_FAUCET_SOL'));
  const DAILY_SOL = Number(need('PEAK_FAUCET_DAILY_SOL'));
  const PER_IP = Number(need('PEAK_FAUCET_PER_IP_PER_DAY'));
  const STATE = need('PEAK_FAUCET_STATE');
  const TRUST_PROXY = process.env.PEAK_TRUST_PROXY === '1';
  const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : { day: 0, solSent: 0, ips: {}, wallets: {} };
  const save = () => saveState(STATE, state);
  let mint = null;
  const enqueue = makeQueue(20); // one claim at a time: one signer, no nonce races, limits checked in order

  const log = (event, data) => console.log(JSON.stringify({ at: new Date().toISOString(), event, ...data }));
  const send = (res, code, body) => {
    res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  };

  async function claim(wallet, ip) {
    const owner = new PublicKey(wallet);
    if (!PublicKey.isOnCurve(owner.toBytes())) throw Object.assign(new Error('not a wallet address'), { code: 400 });
    const now = Date.now();
    const balance = await connection.getBalance(owner);
    const solWanted = balance < SOL * LAMPORTS_PER_SOL ? SOL : 0;
    const r = await runClaim(state, { wallet, ip, now, perIp: PER_IP, dailySol: DAILY_SOL, solWanted, sol: SOL }, {
      save,
      mintUsdc: async () => {
        const ata = await getOrCreateAssociatedTokenAccount(connection, faucet, mint, owner);
        const usdcTx = await mintTo(connection, faucet, mint, ata.address, faucet, USDC);
        return { tokenAccount: ata.address.toBase58(), usdcTx };
      },
      sendSol: () => sendAndConfirmTransaction(connection, new Transaction().add(
        SystemProgram.transfer({ fromPubkey: faucet.publicKey, toPubkey: owner, lamports: Math.round(SOL * LAMPORTS_PER_SOL) }),
      ), [faucet]),
    });
    log('claim', { wallet, usdc: Number(USDC) / 1e6, sol: r.sol, usdcTx: r.usdcTx, solTx: r.solTx, solError: r.solError });
    return { wallet, usdc: Number(USDC) / 1e6, ...r };
  }

  const server = http.createServer(async (req, res) => {
    try {
      await handle(req, res);
    } catch (e) {
      // An RPC failure (or anything else) answers 502; it must not become an unhandled rejection that kills the process.
      log('request-failed', { error: String(e?.message ?? e).slice(0, 200) });
      if (!res.headersSent) send(res, 502, { error: 'faucet unavailable, try again shortly' });
    }
  });

  async function handle(req, res) {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'OPTIONS') return send(res, 204, null);
    if (url.pathname !== '/api/faucet') return send(res, 404, { error: 'not found' });
    if (req.method === 'GET') {
      const sol = (await connection.getBalance(faucet.publicKey)) / LAMPORTS_PER_SOL;
      return send(res, 200, { usdc: Number(USDC) / 1e6, sol: SOL, perWallet: 'once a day', perAddressPerDay: PER_IP, solLeftToday: Math.max(0, DAILY_SOL - (state.day === Math.floor(Date.now() / DAY) ? state.solSent : 0)), faucetSol: sol, mint: mint.toBase58() });
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'POST {"wallet": "..."}' });
    let body = '';
    for await (const chunk of req) { body += chunk; if (body.length > 1_000) return send(res, 413, { error: 'too large' }); }
    const ip = ipBucket(clientIp(req.headers, req.socket.remoteAddress, TRUST_PROXY));
    let wallet;
    try { wallet = JSON.parse(body).wallet; } catch { return send(res, 400, { error: 'POST {"wallet": "..."}' }); }
    try {
      return send(res, 200, await enqueue(() => claim(String(wallet ?? ''), ip)));
    } catch (e) {
      // Only our own 400/429 codes are HTTP statuses; RPC and web3 errors carry codes like -32002 or 'ECONNRESET'.
      const code = [400, 429, 503].includes(e.code) ? e.code : /public key|base58/i.test(e.message) ? 400 : 502;
      if (code === 502) log('claim-failed', { wallet, error: e.message.slice(0, 200) });
      return send(res, code, { error: e.message.slice(0, 200), retryAt: e.retryAt ?? null });
    }
  }

  readConfig(program).then(async (config) => {
    if (!config) throw new Error('PEAK is not initialised on this cluster');
    mint = config.collateralMint;
    const info = await getMint(connection, mint);
    if (!info.mintAuthority?.equals(faucet.publicKey)) throw new Error(`the faucet key ${faucet.publicKey.toBase58()} is not the mint authority of ${mint.toBase58()}`);
    const HOST = process.env.PEAK_BIND_HOST || '0.0.0.0';
    server.listen(PORT, HOST, () => log('faucet-started', { host: HOST, port: PORT, mint: mint.toBase58(), faucet: faucet.publicKey.toBase58() }));
  }).catch((e) => { log('faucet-crashed', { error: e.message }); process.exit(1); });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) main();
