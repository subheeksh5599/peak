import test from 'node:test';
import assert from 'node:assert/strict';
import { decide, record } from '../src/faucet.mjs';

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
