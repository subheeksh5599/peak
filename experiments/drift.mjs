// Does the visible player count still hand traders a free edge?
//
// Replays each game's real SteamCharts hourly history. Every hour a trader
// who can read the chart compares the last `look` hours with the same hours
// a day earlier, goes long if players are up and short if down, is filled at
// the NEXT hour's index (as the program does) and closes `hold` hours later.
// Average result per trade, in basis points, before fees and skew premium:
//
//   no drift funding    the plain 24-hour mean (the earlier design)
//   drift funding       the same, but longs pay shorts (target - index) / index
//                       spread over PEAK_DRIFT_HOURS, where target is the mean
//                       scaled by the last PEAK_TREND_HOURS against a day earlier
//                       (what programs/peak does)
//
// A number far from zero is money a chart reader takes from the other side.
// The worst cell over every look-back and hold is what matters.
//
// Usage: node experiments/drift.mjs   (reads the env vars in .env.example)

import { history } from '../keeper/src/steam.mjs';

const HOUR = 3_600_000;
const num = (k) => {
  const v = Number(process.env[k]);
  if (!process.env[k] || !Number.isFinite(v)) throw new Error(`set ${k} (see .env.example)`);
  return v;
};
const W = num('PEAK_INDEX_WINDOW_HOURS');
const K = num('PEAK_TREND_HOURS');
const CAP = num('PEAK_MAX_TREND_BPS') / 10_000;
const T = num('PEAK_DRIFT_HOURS');
const FEE = num('PEAK_OPEN_FEE_BPS');
const GAMES = (process.env.PEAK_DRIFT_GAMES ?? '').split(',').filter(Boolean).map(Number);
if (GAMES.length === 0) throw new Error('set PEAK_DRIFT_GAMES to a comma list of Steam app ids');
const LOOKS = [1, 3, 6, 12, 24];
const HOLDS = [1, 3, 6, 12, 24];

/** The longest run of consecutive hourly readings at the end of the file. */
function series(points) {
  const byHour = new Map();
  for (const p of points) byHour.set(Math.floor(p.t / HOUR), p.players);
  const hours = [...byHour.keys()].sort((a, b) => a - b);
  let start = hours.length - 1;
  while (start > 0 && hours[start - 1] === hours[start] - 1) start--;
  return hours.slice(start).map((h) => byHour.get(h));
}

const sum = (c, t, n, back = 0) => { let s = 0; for (let j = 0; j < n; j++) s += c[t - back - j]; return s; };
const mean = (c, t) => sum(c, t, W) / W;
const target = (c, t) => mean(c, t) * Math.min(1 + CAP, Math.max(1 - CAP, sum(c, t, K) / sum(c, t, K, 24)));

function edge(c, look, hold, drift) {
  let total = 0, n = 0;
  for (let t = W + 48; t + 1 + hold < c.length; t++) {
    const side = sum(c, t, look) > sum(c, t, look, 24) ? 1 : -1;
    const entry = mean(c, t + 1), exit = mean(c, t + 1 + hold);
    let paid = 0;
    if (drift) for (let s = t + 1; s < t + 1 + hold; s++) paid += (target(c, s) - mean(c, s)) / T;
    total += (side * (exit - entry) - side * paid) / entry * 10_000;
    n++;
  }
  return total / n;
}

const games = [];
for (const app of GAMES) {
  try {
    const c = series((await history(app)).points);
    if (c.length >= W + 48 + 30) games.push({ app, c });
    else console.log(`${app}: only ${c.length} consecutive hours, skipped`);
  } catch (e) {
    console.log(`${app}: ${e.message}`);
  }
}
console.log(`${games.length} games, ${games.map((g) => g.c.length).join('/')} consecutive hours each`);
console.log(`chart-reader edge in bps per trade, averaged over games (round-trip fee ${2 * FEE} bps)`);
const f = (x) => (x >= 0 ? '+' : '') + x.toFixed(0);
for (const drift of [false, true]) {
  console.log(`\n${drift ? 'drift funding' : 'no drift funding'}   rows: trader look-back, columns: hold`);
  console.log('        ' + HOLDS.map((h) => `${h}h`.padStart(7)).join(''));
  let worst = 0;
  for (const look of LOOKS) {
    const cells = HOLDS.map((hold) => {
      const v = games.reduce((a, g) => a + edge(g.c, look, hold, drift), 0) / games.length;
      worst = Math.max(worst, Math.abs(v));
      return f(v).padStart(7);
    });
    console.log(`${String(look).padStart(4)}h   ${cells.join('')}`);
  }
  console.log(`worst cell: ${worst.toFixed(0)} bps`);
}
