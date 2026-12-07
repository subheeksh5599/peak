// Live tests: every assertion here runs against Steam and SteamCharts as they
// are right now. They need the network and nothing else (no key, no wallet).
import { test } from "node:test";
import assert from "node:assert/strict";
import { currentPlayers, topChart, storeFacts, history } from "../src/steam.mjs";
import { rollingIndex, crossCheck } from "../src/index.mjs";

const CS2 = 730;

test("Steam returns a live count for Counter-Strike 2", async () => {
  const r = await currentPlayers(CS2);
  assert.ok(r.players > 100_000, `only ${r.players} players`);
});

test("Steam's top-100 chart lists 100 games", async () => {
  const c = await topChart();
  assert.equal(c.ranks.length, 100);
  assert.ok(c.ranks[0].players >= c.ranks[99].players);
});

test("store facts mark Counter-Strike 2 as free to play", async () => {
  const f = await storeFacts(CS2);
  assert.equal(f.isFree, true);
  assert.match(f.name, /Counter-Strike/);
});

test("SteamCharts history yields a full 24-hour index for Counter-Strike 2", async () => {
  const h = await history(CS2);
  const now = Date.now();
  const r = rollingIndex(h.points, now, { windowHours: 24, minSamples: 20 });
  assert.equal(r.ready, true, `only ${r.samples} hourly samples in the last day`);
  assert.ok(r.index > 100_000);
});

test("Steam's live count and the latest SteamCharts hour agree", async () => {
  const [live, h] = await Promise.all([currentPlayers(CS2), history(CS2)]);
  const last = h.points[h.points.length - 1];
  const r = crossCheck(live, last, { maxGap: 0.25, maxAgeMs: 3 * 3_600_000 });
  assert.equal(r.ok, true, JSON.stringify(r));
});
