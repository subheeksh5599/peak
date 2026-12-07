import { test } from "node:test";
import assert from "node:assert/strict";
import { hourly, rollingIndex, gap, crossCheck, breaker, listable } from "../src/index.mjs";

const H = 3_600_000;
const at = (h, players, min = 0) => ({ t: h * H + min * 60_000, players });

test("hourly keeps the last reading of each hour inside the window", () => {
  const now = 100 * H;
  const rows = hourly([at(70, 1), at(77, 5, 10), at(77, 6, 50), at(99, 9, 59), at(101, 7)], now, 24);
  assert.deepEqual(rows.map((r) => r.players), [6, 9]);
});

test("rolling index refuses to quote a thin window", () => {
  const now = 50 * H;
  const r = rollingIndex([at(49, 100), at(48, 120)], now, { windowHours: 24, minSamples: 20 });
  assert.equal(r.ready, false);
  assert.equal(r.samples, 2);
});

test("rolling index cancels a daily cycle", () => {
  // 48 hours of a game that swings 50% between night and evening every day.
  const pts = [];
  for (let h = 0; h < 48; h++) pts.push(at(h, Math.round(100_000 * (1 + 0.25 * Math.sin((2 * Math.PI * h) / 24)))));
  const a = rollingIndex(pts, 24 * H + 1, { windowHours: 24, minSamples: 24 });
  const b = rollingIndex(pts, 36 * H + 1, { windowHours: 24, minSamples: 24 });
  assert.ok(a.ready && b.ready);
  assert.ok(gap(a.index, b.index) < 0.001, `index moved ${gap(a.index, b.index)} across half a day`);
});

test("cross-check refuses stale history and disagreeing sources", () => {
  const rules = { maxGap: 0.1, maxAgeMs: 2 * H };
  const live = { players: 1_000_000, readAt: 10 * H };
  assert.equal(crossCheck(live, { t: 7 * H, players: 1_000_000 }, rules).reason, "history-stale");
  assert.equal(crossCheck(live, { t: 9.5 * H, players: 700_000 }, rules).reason, "sources-disagree");
  assert.equal(crossCheck(live, { t: 9.5 * H, players: 960_000 }, rules).ok, true);
});

test("breaker holds a one-hour spike and drops it when the next hour does not confirm", () => {
  const rules = { maxJump: 0.3 };
  assert.equal(breaker(100_000, null, 300_000, rules).action, "hold");
  const back = breaker(100_000, 300_000, 105_000, rules);
  assert.equal(back.action, "accept");
  assert.equal(back.dropped, 300_000);
});

test("breaker accepts a launch spike once the next hour confirms it", () => {
  const rules = { maxJump: 0.3 };
  const r = breaker(100_000, 300_000, 320_000, rules);
  assert.equal(r.action, "accept");
  assert.equal(r.confirmed, 300_000);
});

test("listing refuses free games that idle accounts could prop up", () => {
  const rules = { minPlayers: 50_000, minPlayersFree: 500_000 };
  assert.equal(listable({ isFree: true, comingSoon: false }, 207_000, rules).reason, "free-and-fakeable");
  assert.equal(listable({ isFree: true, comingSoon: false }, 1_080_000, rules).ok, true);
  assert.equal(listable({ isFree: false, comingSoon: false }, 112_000, rules).ok, true);
  assert.equal(listable({ isFree: false, comingSoon: true }, 0, rules).reason, "not-released");
  assert.equal(listable({ isFree: false, comingSoon: false }, 20_000, rules).reason, "too-small");
});
