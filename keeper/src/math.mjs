// The program's money math, ported line for line so off-chain readers (the
// API, the app) show the same numbers the program will use. BigInt
// throughout: division truncates toward zero, as Rust's i128 does.
//
// Inputs are the decoded accounts (anchor BN fields are accepted) and
// ConfigParams. Prices are player counts with six decimals (PRICE_SCALE).

export const BPS = 10_000n;
export const FUNDING_SCALE = 1_000_000_000_000n;
export const PRICE_SCALE = 1_000_000n;
export const UNIT_SCALE = 1_000_000_000_000_000_000n;
const SECS_PER_DAY = 86_400n;
const HOUR = 3_600n;

export const big = (x) => (typeof x === 'bigint' ? x : BigInt(x?.toString?.() ?? x));
const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const sign = (side) => (side === 'long' || side?.long !== undefined ? 1n : -1n);

/** fill_price: base × (1 + average skew during the trade / skew_scale), premium capped. */
export function fillPrice(base, skewBefore, skewAfter, p) {
  const scale = big(p.skewScale);
  const cap = (big(p.maxPremiumBps) * scale) / BPS;
  const avg = clamp((big(skewBefore) + big(skewAfter)) / 2n, -cap, cap);
  const b = big(base) * PRICE_SCALE;
  return b + (b * avg) / scale;
}

export const skew = (m) => big(m.oiLong) - big(m.oiShort);

/** Market::mark: the index plus the premium for the current skew. */
export function mark(m, p) {
  const s = skew(m);
  return fillPrice(m.index, s, s, p);
}

/** Market::accrue_funding, applied to a copy up to `now` (unix seconds). */
export function accrue(m, p, now) {
  const out = { ...m };
  const dt = big(now) - big(m.lastFundingTs);
  if (dt <= 0n) return out;
  const index = big(m.index);
  const projected = big(m.projected);
  let cumDrift = big(m.cumDrift);
  if (index > 0n && projected > 0n) {
    cumDrift += (FUNDING_SCALE * (projected - index) * dt) / (index * big(p.driftHours) * HOUR);
  }
  let cumLong = big(m.cumFundingLong);
  let cumShort = big(m.cumFundingShort);
  const l = big(m.oiLong);
  const s = big(m.oiShort);
  const total = l + s;
  if (total > 0n && l !== s) {
    const sk = l > s ? l - s : s - l;
    const add = (FUNDING_SCALE * big(p.fundingBpsPerDay) * sk * dt) / (BPS * SECS_PER_DAY * total);
    if (l > s) cumLong += add;
    else cumShort += add;
  }
  return { ...out, cumDrift, cumFundingLong: cumLong, cumFundingShort: cumShort, lastFundingTs: big(now) };
}

/** value(): price move net of drift funding, capped at the reserve; skew funding owed. */
export function value(pos, m, price) {
  const n = big(pos.notional);
  const entry = big(pos.entryPrice);
  const sg = sign(pos.side);
  const move = ((big(price) - entry) * n) / entry;
  const drift = (sg * (big(m.cumDrift) - big(pos.entryDrift)) * n) / FUNDING_SCALE;
  const raw = sg * move - drift;
  const reserve = big(pos.reserve);
  const pnl = raw < reserve ? raw : reserve;
  const cum = sg === 1n ? big(m.cumFundingLong) : big(m.cumFundingShort);
  const funding = ((cum - big(pos.entryFunding)) * n) / FUNDING_SCALE;
  return { pnl, drift, funding, equity: big(pos.collateral) + pnl - funding };
}

/**
 * Everything the app shows for a filled position at `now`: mark, equity,
 * whether anyone may liquidate it, and the mark at which that starts.
 */
export function health(pos, market, p, now) {
  const m = accrue(market, p, now);
  const price = mark(m, p);
  const v = value(pos, m, price);
  const n = big(pos.notional);
  const maintenance = (n * big(p.maintenanceBps)) / BPS;
  // equity(P) = collateral + sg·n·(P − E)/E − drift − funding; solve equity = maintenance.
  const entry = big(pos.entryPrice);
  const sg = sign(pos.side);
  const shortfall = maintenance - big(pos.collateral) + v.drift + v.funding;
  const liquidationPrice = entry + (sg * shortfall * entry) / n;
  return { ...v, price, maintenance, liquidatable: v.equity < maintenance, liquidationPrice: liquidationPrice > 0n ? liquidationPrice : 0n };
}

/** traders_pnl: what open positions are winning (+) or losing (−), clamped as the program does. */
export function tradersPnl(config, markets) {
  let total = 0n;
  for (const m of markets) {
    if (big(m.index) === 0n) continue;
    const price = mark(m, config.params);
    const longValue = (price * big(m.longUnits)) / UNIT_SCALE;
    const shortValue = (price * big(m.shortUnits)) / UNIT_SCALE;
    const driftOwed = (big(m.cumDrift) * big(m.oiLong) - big(m.longDriftBasis) - (big(m.cumDrift) * big(m.oiShort) - big(m.shortDriftBasis))) / FUNDING_SCALE;
    total += longValue - big(m.oiLong) + (big(m.oiShort) - shortValue) - driftOwed;
  }
  return clamp(total, -big(config.totalCollateral), big(config.totalReserved));
}

/** pool_value: what LP shares are priced on. */
export function poolValue(config, vaultAmount, markets) {
  const v = big(vaultAmount) - big(config.totalCollateral) - tradersPnl(config, markets);
  return v > 0n ? v : 0n;
}
