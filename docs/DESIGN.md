# PEAK design

How a market on a player count works, where each rule is enforced, and what is still a **day-one check**.

## 1. The index

| Step | What happens | Where |
|---|---|---|
| Read | Steam's Web API `GetNumberOfCurrentPlayers` for the game, read once an hour | `keeper/src/steam.mjs` |
| Cross-check | The live count must sit within `PEAK_MAX_SOURCE_GAP` of SteamCharts' latest hourly point, and that point must be younger than `PEAK_MAX_HISTORY_AGE_MIN` | `keeper/src/index.mjs` `crossCheck` |
| Post | The keeper signs `post_sample(hour, players)` for that clock hour | `programs/peak/src/lib.rs` `post_sample` |
| Breaker | A sample more than `max_jump_bps` away from the last accepted one is **held**. The next hour accepts it if it confirms the held value or comes back near the old one. Trading is refused while a sample is held | `breaker` (same rule in Rust and JS) |
| Index | The mean of the last 24 accepted hourly samples, recomputed on chain on every accepted sample; refused until `min_samples` exist | `post_sample` |
| Freshness | Opening, closing and liquidating all refuse an index older than `max_staleness_secs` | `Market::require_fresh` |

**Why a 24-hour mean and not the live count.** Every game swings with its players' day. Measured on 7 Dec 2026 (`experiments/measure.mjs`): a spot reading of Counter-Strike 2 moved 162.6% between its low and high hour of the day, PUBG 800.7%. A perp on the spot number would pay whoever trades the clock. The 24-hour mean cancels the cycle; its worst one-hour move over the last 30 days ranged from 2.64% to 9.21% across the listed games.

**Why hourly.** SteamCharts keeps hourly points, so every on-chain sample has a second public record to be checked against after the fact.

## 2. Listing rule

A game is listable when it is released, has at least `PEAK_MIN_PLAYERS` players, and, if it is free to play, at least `PEAK_MIN_PLAYERS_FREE`.

Free games are where idle accounts live. Games whose idle rewards sell on the Steam market have sat in Steam's top 10 with most of their count made of bots (sources in [EVIDENCE.md](EVIDENCE.md#bots-on-the-chart)). A free account costs nothing, so a free game needs an audience so large that faking a meaningful share of it is impractical. A paid game makes every fake player cost a copy. On the 7 Dec chart the rule refused the three idle games in the top 25 (ROB RUN, Bongo Cat, TBH: Task Bar Hero) and also some real free games (Apex Legends, Team Fortress 2, Warframe). That cost is accepted on purpose.

Markets are listed by the admin, one per game (`list_market`), after the keeper's checks pass.

## 3. Positions

| Rule | Parameter | Enforced in |
|---|---|---|
| Collateral is USDC (a devnet test mint for now) | `collateral_mint` | `init_config` |
| Size = (collateral − open fee) × leverage | `open_fee_bps`, `max_leverage_bps` | `open_position` |
| An order fills at the first index posted after the hour it was placed in; so does a close | — | `fill_position`, `settle_position` (`WaitForNextHour`) |
| Fill price = index × (1 + average skew during the trade / `skew_scale`), premium capped at `max_premium_bps` | `skew_scale`, `max_premium_bps` | `fill_price` |
| Profit = size × (exit price / entry price − 1), long or short | — | `value` |
| An unfilled order can be cancelled (collateral back, fee kept) and cannot be liquidated | — | `cancel_order`, `liquidate` |
| Liquidation marks at the index plus the current skew premium, without waiting | — | `liquidate` |
| Profit is capped at `max_profit_bps` of size | `max_profit_bps` | `value` |
| The pool must have that cap free before a position opens | — | `open_position` (`PoolTooSmall`) |
| One position per owner, market and side | PDA seeds | `OpenPosition` |

### Why fills wait and why there is a premium

The player count is public, and the 24-hour mean moves slowly and partly predictably: the next hourly sample replaces the one from 24 hours ago, and the current count is visible. If trades filled at the index on screen, anyone could buy just before a rise they can already compute, or before a Steam sale everyone knows is coming, and the pool would pay for it.

- **Next-hour fills** remove the one-hour peek: the price is set by a sample nobody had seen when they clicked.
- **The skew premium** is what turns the index into a market price. When everyone wants to be long, longs fill above the index and shorts sell above it, so an expected move is priced in before it happens. Skew is measured in collateral units; `skew_scale` is the long-minus-short at which the premium would reach 100%.
- **What remains:** over several hours the mean still drifts toward the current count. Premium, funding and the open fee make a crowd pay for that drift; a lone trader in a quiet market can still capture some of it. Listed in the README limitations.

## 4. The pool

Liquidity providers deposit USDC and receive LP tokens. The pool is the other side of every trade.

- **Pool value** = vault balance − traders' collateral.
- **Free liquidity** = pool value − the profit cap reserved for every open position.
- LPs withdraw only from free liquidity (`LiquidityReserved`). That is what makes the pool always able to pay a winner in full.
- Earnings: open fees, funding, and the losses of losing traders.

## 5. Funding

The side with more open interest pays the pool, per second, a rate of `funding_bps_per_day × |long − short| / (long + short)`. Balanced books pay nothing; a book with everyone on one side pays the full rate. The pool is paid for carrying the imbalance, and the rate pushes new traders toward the lighter side. Accrued lazily on every sample, open, close and liquidation (`Market::accrue_funding`).

## 6. Liquidation

Anyone may call `liquidate` on a position whose equity (collateral + capped profit − funding owed) is under `maintenance_bps` of its size. The caller earns `liquidation_fee_bps` of size (never more than the equity left); **the trader gets back whatever equity remains**, and the position account's rent returns to the trader.

## 7. Who controls what

| Party | Can | Cannot |
|---|---|---|
| Admin | list markets; set parameters once at `init_config` | move the vault; change a live position |
| Keeper | post one sample per hour per market | post an older hour, a future hour, a zero, or skip the breaker; touch funds |
| LP | deposit; withdraw free liquidity | withdraw what open positions could still win |
| Trader | place, cancel, close own orders | touch someone else's |
| Anyone | fill a pending order or settle a close once the next hour is in | choose the price: it comes from the posted index and the open interest |
| Anyone | liquidate an unhealthy position | liquidate a healthy one (`Healthy`) |

The keeper key is the trust point: it chooses the number that is posted. What limits it today: it cannot post faster than hourly, every post is an event with the hour and count, the breaker refuses sudden jumps, and SteamCharts holds an independent hourly record anyone can compare against. **Day-one check:** a pull-oracle job (an HTTP data feed read by an oracle network on devnet) that would remove the single key.

## 8. Threats

| Threat | Answer |
|---|---|
| Bots inflate a game's count | Listing rule (§2) + breaker (§1) + 24h mean: a farm must run for a day to move the index fully |
| Trading the daily cycle | 24h mean (§1), test `rolling index cancels a daily cycle` |
| Buying just before a predictable sample | next-hour fills (§3), test `an_order_fills_at_the_next_hours_index_not_the_one_the_trader_saw` |
| Piling in before a known sale or patch | skew premium (§3), test `joining_the_crowded_side_costs_more_than_joining_first` |
| Keeper posts a wrong number | Breaker + public hourly record + cross-check before posting; single key remains (see §7) |
| Steam API outage | No sample posted; the index goes stale and trading stops (`IndexStale`) rather than trading on old data |
| Pool cannot pay a winner | Profit cap reserved per position; LP withdrawals limited to free liquidity |
| LP withdraws ahead of known losses | Pool value ignores unrealised PnL today. **Known gap**, listed in the README |
| Game is delisted or dies | Index falls toward zero; shorts profit up to the cap |

## 9. Day-one checks

1. ✅ Program builds and its 19 rules pass in a local SVM test suite.
2. Program deploys to devnet; one market fills 20 hourly samples from the live keeper.
3. Oracle-network HTTP job reading Steam's API on devnet (replaces the keeper key).
