// Measures the numbers PEAK's risk limits are set from, on live data.
//   node experiments/measure.mjs
// For each game on Steam's top-100 chart that passes the listing rule:
//   - the daily swing a spot reading would carry (max/min over the last 24 hours)
//   - the biggest one-hour move of the 24-hour index over the history SteamCharts
//     keeps hourly (that move is what leverage has to survive)
// Listing thresholds come from the environment; nothing has a default.
import { topChart, storeFacts, history } from "../keeper/src/steam.mjs";
import { hourly, rollingIndex, listable } from "../keeper/src/index.mjs";

const need = (k) => {
  const v = process.env[k];
  if (v === undefined || v === "") throw new Error(`set ${k} (see .env.example)`);
  return Number(v);
};
const rules = { minPlayers: need("PEAK_MIN_PLAYERS"), minPlayersFree: need("PEAK_MIN_PLAYERS_FREE") };
const WINDOW = need("PEAK_INDEX_WINDOW_HOURS");
const MIN_SAMPLES = need("PEAK_INDEX_MIN_SAMPLES");
const H = 3_600_000;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

const chart = await topChart();
console.log(`Steam top-100 read at ${new Date(chart.readAt).toISOString()}\n`);
const listed = [];
const refused = [];
for (const row of chart.ranks.slice(0, 30)) {
  const facts = await storeFacts(row.appId).catch(() => null);
  await pause(400);
  if (!facts) continue;
  const verdict = listable(facts, row.players, rules);
  (verdict.ok ? listed : refused).push({ ...row, name: facts.name, isFree: facts.isFree, reason: verdict.reason });
}

console.log("Refused by the listing rule:");
for (const r of refused) console.log(`  #${r.rank} ${r.name} (${r.players.toLocaleString()}, ${r.isFree ? "free" : "paid"}): ${r.reason}`);

console.log("\nListed | players now | 24h index | daily swing of a spot reading | worst 1h index move | hours of history");
for (const r of listed) {
  const h = await history(r.appId).catch((e) => ({ error: e.message }));
  await pause(400);
  if (h.error) {
    console.log(`  ${r.name} | ${r.players.toLocaleString()} | no hourly history (${h.error}): not tradable until it has one`);
    continue;
  }
  const now = h.points[h.points.length - 1].t;
  const day = hourly(h.points, now, 24);
  const swing = day.length ? Math.max(...day.map((p) => p.players)) / Math.min(...day.map((p) => p.players)) - 1 : NaN;
  const recent = hourly(h.points, now, 24 * 60);
  let worst = 0;
  let prev = null;
  for (const p of recent) {
    const idx = rollingIndex(recent, p.t, { windowHours: WINDOW, minSamples: MIN_SAMPLES });
    if (!idx.ready) continue;
    if (prev) worst = Math.max(worst, Math.abs(idx.index / prev - 1));
    prev = idx.index;
  }
  const idx = rollingIndex(h.points, now, { windowHours: WINDOW, minSamples: MIN_SAMPLES });
  console.log(
    `  ${r.name} | ${r.players.toLocaleString()} | ${idx.ready ? idx.index.toLocaleString() : "thin"} | ${(swing * 100).toFixed(1)}% | ${(worst * 100).toFixed(2)}% | ${recent.length}`,
  );
}
console.log(`\nWindow ${WINDOW}h, at least ${MIN_SAMPLES} hourly samples. ${H / 60_000}-minute buckets.`);
