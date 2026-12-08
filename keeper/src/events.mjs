// Steam events that move a player count on a date the market can see coming:
// a free weekend, a deep discount, or a paid game turning free-to-play.
// Each keeper votes to pause new positions on that market until a day after
// the event ends (the 24-hour index is still absorbing it until then).
// Closing, settling and liquidating are never paused by the program.

export const HOUR_SECS = 3600;
/** The program refuses a pause more than this many hours ahead. */
export const MAX_PAUSE_HOURS = 24 * 14;
/** Hours after the event ends that the pause still holds. */
export const TAIL_HOURS = 24;

/**
 * The pause one store item calls for, or null.
 * item: one entry from IStoreBrowseService/GetItems.
 * opts: { nowHour, minDiscountPct, paidAtListing } (paidAtListing: the game
 *   was paid when it was listed, so is_free now means it went free-to-play).
 * Returns { untilHour, reason } with untilHour capped at nowHour + MAX_PAUSE_HOURS.
 */
export function eventPause(item, { nowHour, minDiscountPct, paidAtListing }) {
  if (!item) return null;
  const cap = nowHour + MAX_PAUSE_HOURS;
  const until = (endSecs) => Math.min(cap, Math.ceil(Number(endSecs) / HOUR_SECS) + TAIL_HOURS);
  const fw = item.free_weekend;
  if (fw && Number(fw.end_time) > nowHour * HOUR_SECS) {
    return { untilHour: until(fw.end_time), reason: 'free weekend' };
  }
  if (paidAtListing && item.is_free) {
    return { untilHour: cap, reason: 'went free-to-play' };
  }
  const opt = item.best_purchase_option;
  const pct = Number(opt?.discount_pct ?? 0);
  if (pct >= minDiscountPct) {
    const ends = (opt.active_discounts ?? []).map((d) => Number(d.discount_end_date)).filter((t) => t > nowHour * HOUR_SECS);
    const end = ends.length ? Math.max(...ends) : (nowHour + MAX_PAUSE_HOURS - TAIL_HOURS) * HOUR_SECS;
    return { untilHour: until(end), reason: `${pct}% discount` };
  }
  return null;
}

/**
 * Whether keeper `k` should post a new pause vote. A keeper only ever raises
 * its own vote; an old vote runs out on its hour, so an ended discount never
 * cuts short the tail of its own pause.
 */
export function needsPauseVote(guard, k, pause, nowHour) {
  if (!pause || pause.untilHour <= nowHour) return false;
  const mine = Number(guard?.until?.[k] ?? 0);
  return pause.untilHour > mine;
}

/** The hour new positions are paused until: the quorum-th largest vote (mirrors the program). */
export function pausedUntil(until, keeperCount, quorum) {
  const v = until.slice(0, keeperCount).map(Number).sort((a, b) => b - a);
  const q = Math.max(1, quorum);
  return v.length < q ? 0 : v[q - 1];
}
