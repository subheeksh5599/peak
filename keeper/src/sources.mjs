// What each keeper votes. Three keepers read three different public records
// of the same counter, so the program's 2-of-3 quorum is also a cross-check
// between sources, enforced on chain:
//
//   keeper 0  Steam Web API, live count for the app (GetNumberOfCurrentPlayers)
//   keeper 1  Steam's top-100 chart, a separate Steam service (GetGamesByConcurrentPlayers)
//   keeper 2  SteamCharts' hourly record, only when its latest point falls in the hour being voted
//
// Pure functions: the caller does the reading and passes the results in.

const HOUR_MS = 3_600_000;

export const SOURCES = ['steam-live', 'steam-top-chart', 'steamcharts-hourly'];

/**
 * The count keeper `k` votes for clock hour `hour` (unix hours), or null when
 * its source has nothing for that hour. `reads` holds what each source said:
 * { live: {players, readAt}, chart: {players, readAt} | null, history: {players, t} | null }.
 */
export function voteFor(k, reads, hour) {
  const inHour = (ms) => Math.floor(ms / HOUR_MS) === hour;
  const ok = (n) => Number.isInteger(n) && n > 0;
  if (k === 0) return reads.live && inHour(reads.live.readAt) && ok(reads.live.players) ? reads.live.players : null;
  if (k === 1) return reads.chart && inHour(reads.chart.readAt) && ok(reads.chart.players) ? reads.chart.players : null;
  if (k === 2) return reads.history && inHour(reads.history.t) && ok(reads.history.players) ? reads.history.players : null;
  throw new Error(`no source for keeper ${k}`);
}

/** Has keeper `k` already voted for `hour` on this market, or has the hour already closed? */
export function needsVote(market, k, hour) {
  if (Number(market.lastHour) >= hour) return false;
  if (Number(market.pendingHour) === hour && (market.voted & (1 << k)) !== 0) return false;
  return true;
}

/**
 * After an hour closes, compare what the chain accepted with SteamCharts' own
 * point for that hour. A public audit line, not a gate.
 */
export function audit(accepted, historyPoints, hour) {
  const p = historyPoints.filter((x) => Math.floor(x.t / HOUR_MS) === hour).at(-1);
  if (!p) return { hour, accepted, steamcharts: null };
  const gap = Math.abs(accepted - p.players) / Math.max(accepted, p.players);
  return { hour, accepted, steamcharts: p.players, gap: Number(gap.toFixed(4)) };
}

/**
 * The newest audited hour per app in a run of log lines, so a restarted
 * keeper does not write the same audit line again.
 */
export function auditedFromLog(lines) {
  const seen = new Map();
  for (const l of lines) {
    if (l?.event !== 'audit' || !Number.isInteger(l.appId) || !Number.isInteger(l.hour)) continue;
    if (!(seen.get(l.appId) >= l.hour)) seen.set(l.appId, l.hour);
  }
  return seen;
}
