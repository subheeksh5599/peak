import { test } from 'node:test';
import assert from 'node:assert/strict';
import { samples, checkMarket } from '../src/verify.mjs';

const H = 499_000;
const ring = (vals) => {
  const r = Array.from({ length: 30 }, () => ({ hour: 0, players: 0 }));
  vals.forEach((v, i) => { r[i] = { hour: H + i, players: v }; });
  return r;
};
const market = (vals, index) => ({ appId: 730, ring: ring(vals), cursor: vals.length % 30, count: vals.length, index });
const point = (hour, players) => ({ t: hour * 3_600_000 + 1_200_000, players });

test('samples come back newest first, as the program reads them', () => {
  assert.deepEqual(samples(market([10, 20, 30], 20)).map((s) => s.players), [30, 20, 10]);
});

test('the rebuilt index matches the quoted one when the samples are honest', () => {
  const r = checkMarket(market([100, 200, 300], 200), [], 3);
  assert.equal(r.rebuilt, 200);
  assert.equal(r.indexMatches, true);
});

test('a quoted index that does not follow from its samples is caught', () => {
  assert.equal(checkMarket(market([100, 200, 300], 250), [], 3).indexMatches, false);
});

test('below min samples the program quotes nothing, and so does the rebuild', () => {
  const r = checkMarket(market([100, 200], 0), [], 3);
  assert.equal(r.rebuilt, 0);
  assert.equal(r.indexMatches, true);
});

test('only the last 24 hours count, with the oldest dropped', () => {
  const vals = Array.from({ length: 25 }, (_, i) => (i === 0 ? 1_000_000 : 100));
  assert.equal(checkMarket(market(vals, 100), [], 6).rebuilt, 100);
});

test('every stored hour is compared with SteamCharts for that hour', () => {
  const r = checkMarket(market([100, 110], 105), [point(H, 100), point(H + 1, 100)], 2);
  assert.equal(r.hoursAudited, 2);
  assert.equal(r.worstGap, 0.0909);
  assert.equal(r.meanGap, 0.0454); // mean of the per-hour gaps (0 and 0.0909), rounded to 4 places
});
