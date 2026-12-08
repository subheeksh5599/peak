// Read API without a network: log routes over a temp file, chain routes over stubs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Keypair } from '@solana/web3.js';
import { tail, scan, marketOut, paramsOut, createApi } from '../src/api.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'peak-api-'));
const write = (name, text) => { const f = path.join(tmp, name); fs.writeFileSync(f, text); return f; };
const jsonl = (rows) => rows.map((r) => JSON.stringify(r)).join('\n') + '\n';
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('tail: missing file is empty', () => {
  assert.deepEqual(tail(path.join(tmp, 'nope.log'), 10), []);
});

test('tail: newest `limit` lines, newest last, junk lines skipped', () => {
  const f = write('small.log', jsonl([{ n: 1 }, { n: 2 }, { n: 3 }]) + 'not json\n' + jsonl([{ n: 4 }]));
  assert.deepEqual(tail(f, 2), [{ n: 4 }], 'the junk line counts toward the limit, then is dropped');
  assert.deepEqual(tail(f, 3), [{ n: 3 }, { n: 4 }]);
  assert.deepEqual(tail(f, 100).map((l) => l.n), [1, 2, 3, 4], 'a whole file keeps its first line');
});

test('tail: the line cut by the read window is dropped, even when the fragment parses', () => {
  // limit 10 reads the last 10*600+4096 bytes, which starts inside the 20 KB digit line.
  // Its fragment ("999...") is valid JSON, so only the cut-first-line rule keeps it out.
  const f = write('big.log', '9'.repeat(20_000) + '\n' + jsonl([{ n: 1 }, { n: 2 }, { n: 3 }]));
  assert.deepEqual(tail(f, 10), [{ n: 1 }, { n: 2 }, { n: 3 }]);
});

test('scan: every matching line of the whole file', () => {
  const f = write('scan.log', jsonl([{ event: 'a', i: 1 }, { event: 'b' }, { event: 'a', i: 2 }]) + '{broken\n');
  assert.deepEqual(scan(f, (l) => l.event === 'a').map((l) => l.i), [1, 2]);
  assert.deepEqual(scan(path.join(tmp, 'nope.log'), () => true), []);
});

test('paramsOut: numbers stay numbers, big values become strings, keepers trimmed to keeperCount', () => {
  const k = [Keypair.generate().publicKey, Keypair.generate().publicKey, Keypair.generate().publicKey];
  const out = paramsOut({ minSamples: 6, maintenanceBps: 1000n, oiPerPlayer: { toString: () => '5000' }, keeperCount: 2, keepers: k });
  assert.deepEqual(out, { minSamples: 6, maintenanceBps: '1000', oiPerPlayer: '5000', keeperCount: 2, keepers: [k[0].toBase58(), k[1].toBase58()] });
});

const P = {
  skewScale: 100_000_000_000n, maxPremiumBps: 2000n, maintenanceBps: 1000n, fundingBpsPerDay: 100n,
  driftHours: 24n, minSamples: 6, maxStalenessSecs: 7200n, oiPerPlayer: 5000n,
};
const NOW = 1_800_000_000;
const ADDR = Keypair.generate().publicKey;
const market = (over = {}) => ({
  address: ADDR, appId: 730, count: 9, lastHour: 500_000n, lastAccepted: 1_000_000n, held: 0n,
  index: 1_000_000n, projected: 1_000_000n, indexTs: BigInt(NOW - 60), oiLong: 0n, oiShort: 0n, pendingNotional: 0n,
  cumDrift: 0n, cumFundingLong: 0n, cumFundingShort: 0n, lastFundingTs: BigInt(NOW - 60), ...over,
});

test('marketOut: warming up until the first index, with n/m hours', () => {
  const o = marketOut(market({ index: 0n, count: 3 }), P, NOW);
  assert.equal(o.status, 'warming up: 3/6 hours');
  assert.equal(o.tradable, false);
  assert.equal(o.mark, null);
});

test('marketOut: a held jump pauses trading', () => {
  const o = marketOut(market({ held: 1_500_000n }), P, NOW);
  assert.equal(o.status, 'paused: a jump is waiting for the next hour');
  assert.equal(o.tradable, false);
  assert.equal(o.held, 1_500_000);
});

test('marketOut: a quorum pause for a Steam event closes new positions, one keeper alone does not', () => {
  const p = { ...P, keeperCount: 3, quorum: 2 };
  const hour = Math.floor(NOW / 3600);
  const paused = marketOut(market(), p, NOW, new Map(), { until: [hour + 30, hour + 40, 0] }, '60% discount');
  assert.equal(paused.tradable, false);
  assert.equal(paused.pausedUntilHour, hour + 30);
  assert.equal(paused.status, 'paused for a Steam event (60% discount)');
  const one = marketOut(market(), p, NOW, new Map(), { until: [hour + 30, 0, 0] }, null);
  assert.equal(one.tradable, true);
  assert.equal(one.pausedUntilHour, null);
  const over = marketOut(market(), p, NOW, new Map(), { until: [hour, hour, 0] }, null);
  assert.equal(over.tradable, true, 'a pause ends on its hour');
});

test('marketOut: open while the index is fresh, stale after maxStalenessSecs', () => {
  const open = marketOut(market({ indexTs: BigInt(NOW - 7200) }), P, NOW);
  assert.equal(open.status, 'open');
  assert.equal(open.tradable, true, 'exactly maxStalenessSecs old is still tradable');
  const stale = marketOut(market({ indexTs: BigInt(NOW - 7201) }), P, NOW);
  assert.equal(stale.status, 'stale');
  assert.equal(stale.tradable, false);
});

test('marketOut: listing name or a fallback, strings for money, OI cap = index * oiPerPlayer', () => {
  const o = marketOut(market({ oiLong: 3n, oiShort: 1n }), P, NOW);
  assert.equal(o.name, 'Steam app 730');
  assert.equal(o.free, null);
  assert.equal(o.address, ADDR.toBase58());
  assert.equal(o.skew, '2');
  assert.equal(o.oiCap, (1_000_000n * 5000n).toString());
  assert.equal(typeof o.mark, 'string');
  const named = marketOut(market(), P, NOW, new Map([[730, { name: 'Counter-Strike 2', free: true, tx: 'sig' }]]));
  assert.deepEqual([named.name, named.free, named.listedTx], ['Counter-Strike 2', true, 'sig']);
});

// --- over HTTP -----------------------------------------------------------------

const LOG = write('keeper.log', jsonl([
  { event: 'pass', at: new Date().toISOString() },
  { event: 'vote', at: '2026-12-01T00:00:00Z', appId: 730 },
  { event: 'hour-accepted', appId: 730, hour: 10, at: 'a', sample: 100, index: 100, target: 100, samples: 1 },
  { event: 'hour-held', appId: 730, hour: 11, at: 'b', sample: 300, held: 300, index: 100, target: 100, samples: 1 },
  { event: 'hour-accepted', appId: 570, hour: 10, at: 'c', sample: 50, index: 50, target: 50, samples: 1 },
  { event: 'audit', appId: 730, ok: true },
  { event: 'audit', appId: 570, ok: false },
  { event: 'pass', at: new Date().toISOString() },
]));

let chainReads = 0;
const program = {
  account: {
    config: { fetchNullable: async () => { chainReads++; return { params: P }; } },
    market: { all: async () => [{ publicKey: ADDR, account: market() }] },
  },
};
const connection = { getSlot: async () => 1, getBlockTime: async () => NOW };

async function serve(api) {
  await new Promise((r) => api.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${api.server.address().port}`;
  return { base, close: () => new Promise((r) => api.server.close(r)) };
}

test('HTTP routes', async (t) => {
  const { base, close } = await serve(createApi({ log: LOG, cacheMs: 60_000, tickSecs: 60, connection, program }));
  t.after(close);
  const get = async (p, init) => { const r = await fetch(base + p, init); return { code: r.status, body: r.status === 204 ? null : await r.json(), r }; };

  await t.test('health: ok when the last pass is recent', async () => {
    const { code, body } = await get('/api/health');
    assert.equal(code, 200);
    assert.equal(body.ok, true);
    assert.equal(body.lastVote, '2026-12-01T00:00:00Z');
    assert.equal(body.lastAcceptedHour, 10);
  });

  await t.test('history: accepted and held hours for one app only', async () => {
    const { code, body } = await get('/api/history?appId=730');
    assert.equal(code, 200);
    assert.deepEqual(body.map((h) => [h.hour, h.accepted, h.held ?? null]), [[10, true, null], [11, false, 300]]);
  });

  await t.test('history: 400 without appId', async () => {
    const { code, body } = await get('/api/history');
    assert.equal(code, 400);
    assert.match(body.error, /appId is required/);
  });

  await t.test('audit: one app, or every app without appId', async () => {
    assert.deepEqual((await get('/api/audit?appId=570')).body, [{ event: 'audit', appId: 570, ok: false }]);
    assert.equal((await get('/api/audit')).body.length, 2);
  });

  await t.test('log: passes filtered out, limit applied before the filter', async () => {
    const all = (await get('/api/log')).body;
    assert.equal(all.length, 6);
    assert.ok(all.every((l) => l.event !== 'pass'));
    assert.deepEqual((await get('/api/log?limit=2')).body.map((l) => l.appId), [570], 'last two lines are an audit and a pass');
  });

  await t.test('positions: 400 for a bad or missing owner', async () => {
    assert.equal((await get('/api/positions?owner=not-a-key')).code, 400);
    assert.equal((await get('/api/positions')).code, 400);
  });

  await t.test('markets: read from the chain once, then cached', async () => {
    const a = await get('/api/markets');
    assert.equal(a.code, 200);
    assert.equal(a.body.chainTime, NOW);
    assert.equal(a.body.markets[0].status, 'open');
    await get('/api/markets');
    assert.equal(chainReads, 1);
  });

  await t.test('405 for POST, 204 for OPTIONS, 404 for an unknown route', async () => {
    const post = await get('/api/markets', { method: 'POST', body: '{}' });
    assert.equal(post.code, 405);
    assert.deepEqual(post.body, { error: 'read-only' });
    assert.equal(post.r.headers.get('access-control-allow-origin'), '*');
    assert.equal((await get('/api/markets', { method: 'OPTIONS' })).code, 204);
    assert.equal((await get('/api/nope')).code, 404);
  });
});

test('HTTP: chain failures are 502, health not ok when the log is silent', async (t) => {
  const broken = { account: { config: { fetchNullable: async () => { throw new Error('rpc down'); } }, market: { all: async () => [] } } };
  const { base, close } = await serve(createApi({ log: path.join(tmp, 'empty.log'), cacheMs: 0, tickSecs: 60, connection, program: broken }));
  t.after(close);
  const r = await fetch(base + '/api/config');
  assert.equal(r.status, 502);
  assert.deepEqual(await r.json(), { error: 'rpc down' });
  const h = await (await fetch(base + '/api/health')).json();
  assert.deepEqual(h, { ok: false, lastPass: null, passAgeSecs: null, lastVote: null, lastAcceptedHour: null });
});
test('HTTP: positions are read from the chain once per cache window, whichever owner asks', async (t) => {
  let scans = 0;
  const withPositions = { account: { ...program.account, position: { all: async () => { scans++; return []; } } } };
  const { base, close } = await serve(createApi({ log: LOG, cacheMs: 60_000, tickSecs: 60, connection, program: withPositions }));
  t.after(close);
  for (const owner of [Keypair.generate().publicKey, Keypair.generate().publicKey, ADDR]) {
    const r = await fetch(`${base}/api/positions?owner=${owner.toBase58()}`);
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), []);
  }
  assert.equal(scans, 1);
});
