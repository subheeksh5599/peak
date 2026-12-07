// Console number formats. Runs the TypeScript source directly (node type stripping).
import test from 'node:test';
import assert from 'node:assert/strict';
import { usdc, signedUsdc, players, price, pct, bps, hourLabel, ago, short } from '../src/lib/format.ts';

test('usdc: base units to two decimals with separators, dash for missing', () => {
  assert.equal(usdc('1234500000'), '1,234.50');
  assert.equal(usdc(1n), '0.00');
  assert.equal(usdc(1_500_000, 0), '2');
  assert.equal(usdc(null), '—');
  assert.equal(usdc(undefined), '—');
});

test('signedUsdc: explicit sign with a real minus, never −0.00', () => {
  assert.equal(signedUsdc('12400000'), '+12.40');
  assert.equal(signedUsdc('-3100000'), '−3.10');
  assert.equal(signedUsdc('-1234567890'), '−1,234.57');
  for (const tiny of ['0', '-1', '-4999', '4999', 0]) assert.equal(signedUsdc(tiny), '0.00', `${tiny} rounds to zero`);
  assert.equal(signedUsdc('5000'), '+0.01', 'half a cent rounds up');
  assert.equal(signedUsdc('-5000'), '0.00', 'Math.round(-0.5) is -0, which still prints 0.00');
  assert.equal(signedUsdc('-5001'), '−0.01');
  assert.equal(signedUsdc(null), '—');
});

test('players: whole numbers with separators, dash on 0 and null', () => {
  assert.equal(players(1_069_335), '1,069,335');
  assert.equal(players(1234.6), '1,235');
  assert.equal(players(0), '—');
  assert.equal(players(null), '—');
  assert.equal(players(undefined), '—');
});

test('price: players x 1e6 shown as players with two decimals', () => {
  assert.equal(price('988534560452'), '988,534.56');
  assert.equal(price('1000000'), '1.00');
  assert.equal(price(null), '—');
});

test('pct: signed with a real minus, zero unsigned, never −0.00%', () => {
  assert.equal(pct(0.1234), '+12.34%');
  assert.equal(pct(-0.05), '−5.00%');
  assert.equal(pct(0), '0.00%');
  assert.equal(pct(-0.000001), '0.00%');
  assert.equal(pct(0.5, 0), '+50%');
});

test('bps, hourLabel, ago, short', () => {
  assert.equal(bps(1000), '10%');
  assert.equal(bps('25'), '0.25%');
  assert.equal(hourLabel(500_000), '08:00 UTC');
  const now = Date.parse('2026-12-08T12:00:00Z');
  assert.equal(ago('2026-12-08T11:59:30Z', now), '30s ago');
  assert.equal(ago('2026-12-08T11:50:00Z', now), '10 min ago');
  assert.equal(ago('2026-12-08T09:00:00Z', now), '3 h ago');
  assert.equal(ago('2026-12-08T12:00:05Z', now), '0s ago', 'a clock ahead of ours is not negative');
  assert.equal(ago(null), '—');
  assert.equal(short('ABCDEFGHIJKLMNOP'), 'ABCD…MNOP');
  assert.equal(short(''), '—');
});
