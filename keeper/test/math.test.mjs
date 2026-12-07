import test from 'node:test';
import assert from 'node:assert/strict';
import { fillPrice, accrue, value, health, mark, poolValue } from '../src/math.mjs';

const USDC = 1_000_000n;
const params = {
  skewScale: 100_000n * USDC, maxPremiumBps: 2000n, maintenanceBps: 1000n,
  fundingBpsPerDay: 100n, driftHours: 24n,
};

test('fill price matches the program on the first local fill (CS2 long, 988,534.560452)', () => {
  assert.equal(fillPrice(987_548n, 0n, 199_800_000n, params), 988_534_560_452n);
});

test('fill price matches the rule tests: crowded side pays more, premium capped', () => {
  const p = { ...params, skewScale: 1_000n * USDC };
  assert.equal(fillPrice(100_000n, 0n, 99_900_000n, p), 104_995_000_000n);
  assert.equal(fillPrice(100_000n, 99_900_000n, 199_800_000n, p), 114_985_000_000n);
  const q = { ...params, skewScale: 100n * USDC };
  assert.equal(fillPrice(100_000n, 0n, 999_000_000n, q), 120_000_000_000n);
});

const market = (over = {}) => ({
  index: 100_000n, projected: 100_000n, oiLong: 0n, oiShort: 0n, cumDrift: 0n,
  cumFundingLong: 0n, cumFundingShort: 0n, lastFundingTs: 0n, longUnits: 0n, shortUnits: 0n,
  longDriftBasis: 0n, shortDriftBasis: 0n, ...over,
});
const longPos = { side: { long: {} }, notional: 199_800_000n, collateral: 99_900_000n, reserve: 199_800_000n, entryPrice: 100_000_000_000n, entryDrift: 0n, entryFunding: 0n };

test('a long is valued as the rule test pays it: 129.537 USDC after +15% and four hours of funding', () => {
  const m = accrue(market({ oiLong: 199_800_000n }), params, 4 * 3600);
  const v = value(longPos, m, 115_000_000_000n);
  assert.equal(v.pnl, 29_970_000n);
  assert.equal(v.funding, 332_999n, "0.333 less integer truncation, as the program computes it");
  assert.equal(v.equity, 129_537_001n);
});

test('drift funding: a long pays while the target sits above the index', () => {
  const m = accrue(market({ projected: 110_000n, oiLong: 199_800_000n, oiShort: 199_800_000n }), params, 24 * 3600);
  const v = value(longPos, m, 100_000_000_000n);
  assert.equal(v.drift, 19_980_000n, '10% gap over 24 hours on 199.8');
  assert.equal(v.equity, 99_900_000n - 19_980_000n);
});

test('the liquidation price is where equity meets maintenance', () => {
  const pos = { ...longPos, notional: 299_700_000n, reserve: 299_700_000n };
  const h = health(pos, market({ lastFundingTs: 0n }), params, 0);
  assert.equal(h.liquidatable, false);
  const atLiq = value(pos, market(), h.liquidationPrice);
  assert.ok(atLiq.equity - h.maintenance <= 1n && atLiq.equity - h.maintenance >= -1n, `equity ${atLiq.equity} vs ${h.maintenance}`);
  const below = health(pos, market({ index: 76_000n }), params, 0);
  assert.equal(below.liquidatable, true);
});

test('pool value subtracts what open positions are winning', () => {
  const units = (199_800_000n * 1_000_000_000_000_000_000n) / 100_000_000_000n;
  const m = market({ index: 110_000n, projected: 110_000n, oiLong: 199_800_000n, longUnits: units });
  const config = { params, totalCollateral: 99_900_000n, totalReserved: 199_800_000n };
  assert.equal(mark(m, params), 110_000n * 1_000_000n + (110_000n * 1_000_000n * 199_800_000n) / params.skewScale);
  const vault = 10_000n * USDC + 99_900_000n;
  const pv = poolValue(config, vault, [m]);
  assert.ok(pv < 10_000n * USDC - 19_000_000n, `pool ${pv}: the long's ~+20 is owed`);
});
