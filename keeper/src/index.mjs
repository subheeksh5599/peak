// The index a PEAK market trades on, and the rules that guard it.
// Pure functions: no network, no clock reads, no defaults. Every threshold is
// passed in by the caller, which reads it from the environment.

const HOUR = 3_600_000;

/**
 * Collapse raw samples into one reading per clock hour (the last one in that
 * hour wins), keeping only hours inside (now - windowHours, now].
 */
export function hourly(points, now, windowHours) {
  const from = now - windowHours * HOUR;
  const byHour = new Map();
  for (const p of points) {
    if (p.t <= from || p.t > now) continue;
    const h = Math.floor(p.t / HOUR);
    const prev = byHour.get(h);
    if (!prev || p.t >= prev.t) byHour.set(h, p);
  }
  return [...byHour.values()].sort((a, b) => a.t - b.t);
}

/**
 * The traded index: the mean of the hourly readings in the window.
 * A 24-hour window cancels the daily cycle (every game peaks in its players'
 * evening and dips at night), so nobody can earn by trading the clock.
 * Refuses to produce a number when the window is too thin.
 */
export function rollingIndex(points, now, { windowHours, minSamples }) {
  const rows = hourly(points, now, windowHours);
  if (rows.length < minSamples) {
    return { ready: false, samples: rows.length, needed: minSamples };
  }
  const sum = rows.reduce((s, r) => s + r.players, 0);
  return {
    ready: true,
    index: Math.round(sum / rows.length),
    samples: rows.length,
    from: rows[0].t,
    to: rows[rows.length - 1].t,
  };
}

/** Relative gap between two readings, as a fraction of the larger one. */
export function gap(a, b) {
  const hi = Math.max(a, b);
  if (hi === 0) return 0;
  return Math.abs(a - b) / hi;
}

/**
 * Two independent reads must agree before a sample is posted: Steam's live
 * count and the latest hourly SteamCharts point. They sample the same counter
 * at different moments, so a small gap is normal and a large one means one
 * source is broken or stale.
 */
export function crossCheck(live, chartPoint, { maxGap, maxAgeMs }) {
  const age = live.readAt - chartPoint.t;
  if (age > maxAgeMs) return { ok: false, reason: "history-stale", age };
  const g = gap(live.players, chartPoint.players);
  if (g > maxGap) return { ok: false, reason: "sources-disagree", gap: g };
  return { ok: true, gap: g, age };
}

/**
 * Circuit breaker on a new hourly sample. A jump bigger than maxJump from the
 * last accepted sample is held, not posted; it is accepted only when the next
 * reading confirms it (lands within maxJump of the held value). A real launch
 * spike confirms itself an hour later; a glitch or a one-hour bot burst does not.
 */
export function breaker(lastAccepted, held, next, { maxJump }) {
  if (lastAccepted == null) return { action: "accept", value: next };
  if (held != null) {
    if (gap(held, next) <= maxJump) return { action: "accept", value: next, confirmed: held };
    if (gap(lastAccepted, next) <= maxJump) return { action: "accept", value: next, dropped: held };
    return { action: "hold", value: next, replaced: held };
  }
  if (gap(lastAccepted, next) <= maxJump) return { action: "accept", value: next };
  return { action: "hold", value: next };
}

/**
 * Listing rule. A free-to-play game can be propped up by idle accounts that
 * cost nothing (games whose idle rewards sell on the Steam market have sat in
 * the top 10 on bots), so free games need a far larger audience before faking
 * a meaningful share of it becomes too expensive. A paid game makes every fake
 * player cost a copy. Unreleased games have no count to trade.
 */
export function listable(facts, players, { minPlayers, minPlayersFree }) {
  if (facts.comingSoon) return { ok: false, reason: "not-released" };
  if (players < minPlayers) return { ok: false, reason: "too-small" };
  if (facts.isFree && players < minPlayersFree) return { ok: false, reason: "free-and-fakeable" };
  return { ok: true };
}
