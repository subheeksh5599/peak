// Checking the keepers without trusting them: rebuild a market's index from
// the samples stored on chain, and compare every stored hour with SteamCharts'
// own record for that hour (SteamCharts polls Steam separately).

import { audit } from './sources.mjs';

export const WINDOW = 24;

/** The stored samples, newest first (mirrors Market::recent in the program). */
export function samples(market) {
  const ring = market.ring;
  const n = Math.min(Number(market.count), ring.length);
  const out = [];
  for (let j = 0; j < n; j++) {
    const s = ring[(Number(market.cursor) + ring.length - 1 - j) % ring.length];
    out.push({ hour: Number(s.hour), players: Number(s.players) });
  }
  return out;
}

/**
 * The index rebuilt from the chain's own samples, the index the chain quotes,
 * and each of the last 24 hours against SteamCharts.
 * minSamples: below it the program quotes no index (0).
 */
export function checkMarket(market, historyPoints, minSamples) {
  const s = samples(market);
  const win = s.slice(0, WINDOW);
  const rebuilt = s.length >= minSamples && win.length ? Math.floor(win.reduce((a, x) => a + x.players, 0) / win.length) : 0;
  const hours = win.map((x) => audit(x.players, historyPoints, x.hour));
  const audited = hours.filter((h) => h.steamcharts != null);
  const worst = audited.reduce((m, h) => Math.max(m, h.gap), 0);
  const meanGap = audited.length ? audited.reduce((a, h) => a + h.gap, 0) / audited.length : null;
  return {
    appId: market.appId,
    quoted: Number(market.index),
    rebuilt,
    indexMatches: rebuilt === Number(market.index),
    hoursOnChain: win.length,
    hoursAudited: audited.length,
    meanGap: meanGap == null ? null : Number(meanGap.toFixed(4)),
    worstGap: Number(worst.toFixed(4)),
    hours,
  };
}
