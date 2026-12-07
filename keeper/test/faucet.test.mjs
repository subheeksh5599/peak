import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { decide, record, clientIp, ipBucket, saveState, runClaim, makeQueue } from '../src/faucet.mjs';

const fresh = () => ({ day: 0, solSent: 0, ips: {}, wallets: {} });
const opts = { perIp: 2, dailySol: 0.05, solWanted: 0.02 };
const T = 1_796_660_000_000;

test('a wallet claims once a day', () => {
  const s = fresh();
  assert.equal(decide(s, { ...opts, wallet: 'A', ip: '1', now: T }).ok, true);
  record(s, { wallet: 'A', ip: '1', now: T, sol: 0.02 });
  const again = decide(s, { ...opts, wallet: 'A', ip: '2', now: T + 3_600_000 });
  assert.equal(again.ok, false);
  assert.equal(again.retryAt, T + 86_400_000);
  assert.equal(decide(s, { ...opts, wallet: 'A', ip: '2', now: T + 86_400_001 }).ok, true);
});

test('one address cannot claim for many wallets', () => {
  const s = fresh();
  for (const w of ['A', 'B']) {
    assert.equal(decide(s, { ...opts, wallet: w, ip: '9', now: T }).ok, true);
    record(s, { wallet: w, ip: '9', now: T, sol: 0 });
  }
  assert.equal(decide(s, { ...opts, wallet: 'C', ip: '9', now: T }).ok, false);
});

test('SOL stops at the daily cap; test USDC still flows', () => {
  const s = fresh();
  const claims = ['A', 'B', 'C'].map((w, i) => {
    const d = decide(s, { ...opts, wallet: w, ip: String(i), now: T });
    record(s, { wallet: w, ip: String(i), now: T, sol: d.sendSol ? 0.02 : 0 });
    return d;
  });
  assert.deepEqual(claims.map((d) => [d.ok, d.sendSol]), [[true, true], [true, true], [true, false]]);
});

test('a wallet that already has fee money gets no SOL', () => {
  assert.equal(decide(fresh(), { ...opts, solWanted: 0, wallet: 'A', ip: '1', now: T }).sendSol, false);
});
test('behind the proxy the address is the entry the proxy appended, not one the client wrote', () => {
  assert.equal(clientIp({ 'x-forwarded-for': '6.6.6.6, 1.2.3.4' }, '127.0.0.1', true), '1.2.3.4');
  assert.equal(clientIp({ 'x-forwarded-for': '1.2.3.4' }, '127.0.0.1', true), '1.2.3.4');
  assert.equal(clientIp({ 'x-forwarded-for': '6.6.6.6' }, '9.9.9.9', false), '9.9.9.9', 'without trustProxy the header is ignored');
  assert.equal(clientIp({}, '127.0.0.1', true), '127.0.0.1');
});

test('expired wallet locks are dropped at the day boundary; live ones stay', () => {
  const s = fresh();
  record(s, { wallet: 'old', ip: '1', now: T, sol: 0 });
  record(s, { wallet: 'new', ip: '1', now: T + 86_000_000, sol: 0 });
  decide(s, { ...opts, wallet: 'X', ip: '2', now: T + 86_400_000 + 1 });
  assert.deepEqual(Object.keys(s.wallets), ['new']);
});

test('the state file is replaced whole', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'peak-faucet-'));
  const f = path.join(dir, 'state.json');
  saveState(f, { day: 1, solSent: 0.02, ips: { a: 1 }, wallets: {} });
  assert.deepEqual(JSON.parse(fs.readFileSync(f, 'utf8')).ips, { a: 1 });
  assert.deepEqual(fs.readdirSync(dir), ['state.json'], 'no temp file left behind');
  fs.rmSync(dir, { recursive: true, force: true });
});

const claimOpts = { ...opts, wallet: 'A', ip: '1', now: T, sol: 0.02 };

test('a failed SOL send still counts the claim, so the wallet cannot mint again', async () => {
  const s = fresh();
  let saves = 0;
  const r = await runClaim(s, claimOpts, {
    mintUsdc: async () => ({ usdcTx: 'mint-sig', tokenAccount: 'ata' }),
    sendSol: async () => { throw new Error('blockhash not found'); },
    save: () => { saves++; },
  });
  assert.deepEqual([r.usdcTx, r.sol, r.solTx, r.solError], ['mint-sig', 0, null, 'blockhash not found']);
  assert.equal(s.wallets.A, T);
  assert.equal(s.solSent, 0, 'SOL that never left is not counted against the cap');
  assert.ok(saves >= 1);
  await assert.rejects(runClaim(s, { ...claimOpts, ip: '2' }, { mintUsdc: async () => assert.fail('minted twice'), sendSol: async () => 'x', save: () => {} }), /already claimed/);
});

test('a failed mint records nothing', async () => {
  const s = fresh();
  await assert.rejects(runClaim(s, claimOpts, { mintUsdc: async () => { throw new Error('rpc down'); }, sendSol: async () => 'x', save: () => {} }), /rpc down/);
  assert.deepEqual(s.wallets, {});
});

test('a full claim sends SOL and counts it', async () => {
  const s = fresh();
  const r = await runClaim(s, claimOpts, { mintUsdc: async () => ({ usdcTx: 'm' }), sendSol: async () => 'sol-sig', save: () => {} });
  assert.deepEqual([r.sol, r.solTx, s.solSent], [0.02, 'sol-sig', 0.02]);
});
test('IPv6 addresses count per /64, so one connection cannot rotate through its prefix', () => {
  assert.equal(ipBucket('2001:db8:1:2:aaaa::1'), '2001:db8:1:2::/64');
  assert.equal(ipBucket('2001:0db8:0001:0002:ffff:ffff:ffff:ffff'), '2001:db8:1:2::/64');
  assert.equal(ipBucket('2001:db8::1'), '2001:db8:0:0::/64');
  assert.equal(ipBucket('[2001:db8:1:2::9]'), '2001:db8:1:2::/64');
  assert.equal(ipBucket('::ffff:203.0.113.7'), '203.0.113.7');
  assert.equal(ipBucket('203.0.113.7'), '203.0.113.7');
  assert.equal(ipBucket('::1'), '0:0:0:0::/64');
  assert.equal(ipBucket(undefined), 'unknown');
});
test('claims run one at a time and a full queue answers 503 instead of growing', async () => {
  const enqueue = makeQueue(2);
  const order = [];
  let release;
  const gate = new Promise((r) => { release = r; });
  const a = enqueue(async () => { await gate; order.push('a'); return 'a'; });
  const b = enqueue(async () => { order.push('b'); throw new Error('b failed'); });
  await assert.rejects(enqueue(async () => 'c'), (e) => e.code === 503);
  release();
  assert.equal(await a, 'a');
  await assert.rejects(b, /b failed/);
  assert.deepEqual(order, ['a', 'b'], 'in order, the second only after the first');
  assert.equal(await enqueue(async () => 'd'), 'd', 'room again once the queue drains, after a failure too');
});
