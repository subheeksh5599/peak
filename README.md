<div align="center">

# PEAK

### Go long or short on how many people are playing a game.

[![Stage](https://img.shields.io/badge/stage-program%20%2B%20index%20built,%20not%20deployed-f59e0b)](#live-status)
![Tests](https://img.shields.io/badge/tests-25%20passing-2ecc71)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow)](LICENSE)
![Stack](https://img.shields.io/badge/Solana%20·%20Anchor%201.2%20·%20Steam%20Web%20API%20·%20Node-14151a)

[![Run it](https://img.shields.io/badge/▶-run%20the%20tests-2563eb)](#-see-it-in-one-command)
[![Honesty table](https://img.shields.io/badge/honesty-status%20table-6b7280)](#whats-real-vs-pending--the-honesty-table)
[![Design](https://img.shields.io/badge/docs-design-111827)](docs/DESIGN.md)
[![Evidence](https://img.shields.io/badge/docs-evidence-111827)](docs/EVIDENCE.md)
[![Pitch](https://img.shields.io/badge/docs-pitch-111827)](docs/PITCH.md)

</div>

> **Status: the on-chain program and the index are built and tested; nothing is deployed yet.** The program's rules pass 13 tests in a local Solana VM, and the index code passes 12 tests, 5 of them against Steam's live data. The devnet deployment, the hourly keeper loop and the trading app are not built. Every row below says which is which.

Every game on Steam has a public number: how many people are playing it right now. Counter-Strike 2 had 1,069,335 at 15:18 UTC on 7 December 2026. PEAK turns that number into a market. Think a new release is about to take off? Go long. Think a hyped game is dead in two weeks? Go short. Players, streamers and studios argue about this every day. PEAK lets them put a price on it, with leverage, and get out whenever they want.

```
the spot count  = swings 100-800% inside one day as players wake up and go to bed
the PEAK index  = the mean of the last 24 hourly counts, computed on chain: worst 1-hour move 2.6-9.2% over 30 days
```

## Live status

| Surface | Status | The evidence |
|---|---|---|
| On-chain program `programs/peak` (index, pool, positions, funding, liquidation) | **Built, tested locally** | 13 rule tests in `programs/peak/tests/rules.rs`, LiteSVM |
| Index, cross-check, breaker and listing rule `keeper/src/index.mjs` | **Built, tested** | 7 unit tests in `keeper/test/index.test.mjs` |
| Steam and SteamCharts readers `keeper/src/steam.mjs` | **Live** | 5 tests against the real APIs in `keeper/test/live.test.mjs` |
| Risk numbers measured on live data | **Done** | `experiments/measure.mjs`, results in [EVIDENCE.md](docs/EVIDENCE.md#live-data-re-run-experimentsmeasuremjs-to-reproduce-values-move-every-hour) |
| Program on devnet | **Not deployed** | nothing yet |
| Hourly keeper loop posting samples on chain | **Not built** | nothing yet |
| Trading app | **Not built** | nothing yet |

## The 20-second pitch

People already bet on Steam player counts. Prediction markets have run one-off questions like "Will Lost Ark be #1 for peak players on Steam on February 25?" ($41,805 traded). Those are dated yes/no tickets: they close, they disappear, and there is no position to hold, lever or sell.

**PEAK is a perpetual market on the count itself.** One market per game, open all the time. A long earns when the 24-hour player average rises, a short when it falls. A pool of liquidity providers takes the other side and earns fees and funding. Every rule that protects money runs inside the Solana program, not on a server.

## Table of contents

- [Live status](#live-status)
- [The 20-second pitch](#the-20-second-pitch)
- [▶ See it in one command](#-see-it-in-one-command)
- [What PEAK is NOT](#what-peak-is-not)
- [The problem I set out to solve](#the-problem-i-set-out-to-solve)
- [What I built](#what-i-built)
- [Architecture](#architecture)
- [A trade, step by step](#a-trade-step-by-step)
- [Where the guarantee is enforced](#where-the-guarantee-is-enforced)
- [What the index measures](#what-the-index-measures)
- [Engineering decisions & the traps that taught me something](#engineering-decisions--the-traps-that-taught-me-something)
- [What's real vs pending — the honesty table](#whats-real-vs-pending--the-honesty-table)
- [Attack → test](#attack--test)
- [Limitations](#limitations)
- [Tech stack](#tech-stack)
- [Project layout](#project-layout)
- [Build plan](#build-plan)
- [Tests](#tests)
- [License](#license)

## ▶ See it in one command

The index tests, including five against Steam's live API (network only, no key, no wallet):

```
$ npm test

> peak@0.1.0 test
> node --test keeper/test/

✔ hourly keeps the last reading of each hour inside the window (3.185792ms)
✔ rolling index refuses to quote a thin window (0.598667ms)
✔ rolling index cancels a daily cycle (2.777792ms)
✔ cross-check refuses stale history and disagreeing sources (0.603458ms)
✔ breaker holds a one-hour spike and drops it when the next hour does not confirm (0.190458ms)
✔ breaker accepts a launch spike once the next hour confirms it (0.099542ms)
✔ listing refuses free games that idle accounts could prop up (0.192542ms)
✔ Steam returns a live count for Counter-Strike 2 (193.491292ms)
✔ Steam's top-100 chart lists 100 games (331.20375ms)
✔ store facts mark Counter-Strike 2 as free to play (473.101167ms)
✔ SteamCharts history yields a full 24-hour index for Counter-Strike 2 (359.2035ms)
✔ Steam's live count and the latest SteamCharts hour agree (53.627583ms)
ℹ tests 12
ℹ suites 0
ℹ pass 12
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 1555.154167
```

The program's rules, run against the compiled program in a local Solana VM (needs the Solana and Anchor toolchains; run `anchor build` first):

```
$ cargo test -p peak --test rules
running 13 tests
test a_sample_for_the_same_hour_or_a_future_hour_is_refused ... ok
test index_is_the_mean_of_accepted_hourly_samples_once_enough_exist ... ok
test only_the_keeper_can_post_a_sample ... ok
test a_one_hour_spike_is_held_and_blocks_trading_until_the_next_hour_settles_it ... ok
test a_position_the_pool_cannot_cover_is_refused ... ok
test liquidity_backing_open_positions_cannot_be_withdrawn ... ok
test a_long_is_paid_its_share_of_the_rise_in_players ... ok
test a_healthy_position_cannot_be_liquidated ... ok
test a_short_is_paid_when_players_leave ... ok
test liquidation_pays_the_liquidator_a_fee_and_returns_the_rest_to_the_trader ... ok
test trading_stops_when_the_index_goes_stale ... ok
test profit_never_exceeds_the_reserve_the_pool_set_aside ... ok
test the_heavier_side_pays_funding_and_a_balanced_book_pays_none ... ok

test result: ok. 13 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.13s
```

The risk numbers, measured on today's chart (`cp .env.example .env`, fill in the thresholds, then `npm run measure`). Output from 7 December 2026, trimmed:

```
Refused by the listing rule:
  #4 ROB RUN (320,029, free): free-and-fakeable
  #5 Bongo Cat (206,995, free): free-and-fakeable
  #7 Deadlock (129,036, paid): not-released
  #21 TBH: Task Bar Hero (63,054, free): free-and-fakeable

Listed | players now | 24h index | daily swing of a spot reading | worst 1h index move | hours of history
  Counter-Strike 2 | 1,069,335 | 763,120 | 162.6% | 3.28% | 750
  PUBG: BATTLEGROUNDS | 646,465 | 328,040 | 800.7% | 9.21% | 750
  Slay the Spire 2 | 110,280 | 74,886 | 112.2% | 7.77% | 750
  Phantom Blade Zero | 71,579 | 34,993 | 503.4% | 8.22% | 729
```

## What PEAK is NOT

- **Not a bet on who wins a match.** It trades how many people play, not results.
- **Not a yes/no ticket.** There is no expiry; you hold a position and close it when you like.
- **Not a new idea outside games.** Perpetuals on a number nobody can buy (a price index, a rate) are an old tool. What is new here is the number: a game's live audience, with an index built so the daily cycle and idle-account farms cannot be traded.
- **Not live.** See the [honesty table](#whats-real-vs-pending--the-honesty-table).

## The problem I set out to solve

A game's player count is the most watched number in gaming. It decides whether a launch was a hit, whether a studio's next game gets funded, and whether a streamer's audience follows. People argue about it all day. The only way to put money behind that view today is a one-off yes/no question that someone has to list, that closes on a date, and that cannot be sold at a fair price halfway.

Two things make the number hard to trade honestly, and both are measured, not guessed:

1. **It swings every day.** Counter-Strike 2's spot count moved 162.6% between its quietest and busiest hour on 7 December; PUBG's moved 800.7%. A market on the raw count pays whoever trades the clock.
2. **It can be farmed.** Free idle games whose rewards sell on the Steam market have sat in Steam's top 10 on bots: about half of one game's count, by its own developer's account, and about two-thirds of another's ([sources](docs/EVIDENCE.md#bots-on-the-chart)).

## What I built

- **An index that cannot be traded on the clock.** The program keeps the last 24 accepted hourly samples and quotes their mean. Over the last 30 days, the worst one-hour move of that mean was 2.64% to 9.21% across the listed games.
- **A breaker for sudden jumps.** A sample more than `max_jump_bps` from the last accepted one (30% in the tests) is held. The next hour either confirms it (a real launch) or drops it (a glitch or a burst of bots). Trading is refused while a sample is held.
- **A listing rule against idle farms.** Free games need far more players than paid ones before they can list (500,000 against 50,000 in the measured run): a fake account on a paid game costs a copy. On the 7 December chart it refused all three idle games in the top 25.
- **A pool that can always pay.** Profit on any position is capped at its size, and the pool keeps that much free for every open position. Liquidity providers cannot withdraw it.
- **Funding that pays for imbalance.** The heavier side pays the pool, per second, in proportion to how lopsided the book is.
- **Liquidation that gives the rest back.** Anyone can close a position under maintenance margin. The caller gets a fee (1% of size in the tests) and the trader gets back whatever equity is left.

## Architecture

```mermaid
flowchart TB
  subgraph Sources["Public data"]
    direction LR
    S1["Steam Web API<br/>live count, top-100 chart, store facts"]
    S2["SteamCharts<br/>hourly history"]
  end
  subgraph Keeper["keeper/ (Node)"]
    direction LR
    K1["steam.mjs<br/>reads both sources"]
    K2["index.mjs<br/>cross-check, breaker, listing rule"]
  end
  subgraph Chain["programs/peak (Solana)"]
    direction LR
    P1["post_sample<br/>24-hour ring, mean, held jumps"]
    P2["open / close / liquidate<br/>positions, funding, profit cap"]
    P3["deposit / withdraw<br/>LP pool, reserved liquidity"]
  end
  S1 --> K1
  S2 --> K1
  K2 -->|"one signed sample per hour"| P1
```

The keeper reads Steam and checks it against SteamCharts before it signs anything; the only thing that crosses into the chain is one sample per game per hour. Everything that moves money (the index, the breaker, positions, the pool's reserve, funding, liquidation) is decided inside the program.

| Instruction | Who | What it does |
|---|---|---|
| `init_config` | admin, once | sets the collateral mint, keeper key and every risk parameter |
| `list_market` | admin | opens a market for one Steam app ID |
| `post_sample` | keeper | posts one hour's count; the program applies the breaker and recomputes the index |
| `deposit_liquidity` / `withdraw_liquidity` | anyone | LP tokens in and out; withdrawals only from free liquidity |
| `open_position` / `close_position` | trader | long or short, 1x up to `max_leverage_bps` (3x in the tests) |
| `liquidate` | anyone | closes a position under maintenance margin |

## A trade, step by step

Taken from `a_long_is_paid_its_share_of_the_rise_in_players`:

1. The index sits at 100,000 after three hourly samples.
2. A trader posts 100 USDC at 2x. The 0.1% fee leaves 99.9 posted and a size of 199.8. The pool sets aside 199.8 as the most this position can win.
3. Three hours at 130,000 move the mean to 115,000: +15%.
4. Only longs are open, so they pay the full funding rate: 1% a day on 199.8 for three hours is 0.24975.
5. Closing pays 99.9 + 29.97 − 0.24975 = **129.62 USDC**. The test asserts the program paid exactly that, to within one unit of rounding.

## Where the guarantee is enforced

| Guarantee | Enforced in | The test that covers it |
|---|---|---|
| Only the keeper posts, once per hour, never ahead of the clock | `post_sample` | `only_the_keeper_can_post_a_sample`, `a_sample_for_the_same_hour_or_a_future_hour_is_refused` |
| No index until enough hours exist | `post_sample` (`min_samples`) | `index_is_the_mean_of_accepted_hourly_samples_once_enough_exist` |
| A sudden jump waits for confirmation and freezes trading | `breaker`, `Market::require_fresh` | `a_one_hour_spike_is_held_and_blocks_trading_until_the_next_hour_settles_it` |
| No trading on an old index | `Market::require_fresh` | `trading_stops_when_the_index_goes_stale` |
| The pool can always pay a winner | `open_position` reserve, `value` cap | `a_position_the_pool_cannot_cover_is_refused`, `profit_never_exceeds_the_reserve_the_pool_set_aside` |
| LPs cannot pull money open positions may need | `withdraw_liquidity` | `liquidity_backing_open_positions_cannot_be_withdrawn` |
| Liquidation only below maintenance; the trader keeps the rest | `liquidate` | `a_healthy_position_cannot_be_liquidated`, `liquidation_pays_the_liquidator_a_fee_and_returns_the_rest_to_the_trader` |
| Funding is zero when balanced and charged to the heavier side | `Market::accrue_funding` | `the_heavier_side_pays_funding_and_a_balanced_book_pays_none` |
| The daily cycle cancels out | `rollingIndex` (keeper) and the on-chain mean | `rolling index cancels a daily cycle` |

## What the index measures

The mean of the last 24 accepted hourly counts of players **in the game** (Steam's `GetNumberOfCurrentPlayers`), as the keeper posted them. Before posting, the keeper requires Steam's live count to sit within a set gap of SteamCharts' latest hourly point, which is a separate public record of the same counter. That second record is what anyone can use afterwards to check every sample the keeper posted.

## Engineering decisions & the traps that taught me something

- **The live count is the wrong number to trade.** I started with the spot count, then measured a day of it: 100-800% swings between night and evening. A 24-hour mean kills that, and the test `rolling index cancels a daily cycle` proves it on a 50% sine-wave day.
- **Bots made me split the listing rule by price.** The top-100 chart had three idle games in the top 25. A paid/free split refused all three without a hand-kept blocklist, and it also refused some real free games. I took that cost.
- **The breaker had to let launches through.** A plain "refuse big jumps" rule would freeze the market on exactly the day people want to trade it. Holding the jump for one hour and accepting it if the next hour agrees separates a launch from a glitch.
- **Profit is capped so the pool never runs dry.** A game can 10x its audience. Without a cap, one lucky long could drain the pool. With it, every open position has its maximum payout set aside.
- **Funding was off by a factor I wrote down wrong, not the program.** My first test expected 129.85 back; the program paid 129.62. The difference was three hours of funding I had forgotten. The test now states the funding line explicitly.

## What's real vs pending — the honesty table

| Item | Status | Proof |
|---|---|---|
| Program logic: index, breaker, pool, positions, funding, liquidation | Real, tested in a local Solana VM | `programs/peak/tests/rules.rs`, 13 passing |
| Index math, cross-check, breaker, listing rule (keeper side) | Real, tested | `keeper/test/index.test.mjs`, 7 passing |
| Reading Steam and SteamCharts | Real, tested against the live APIs | `keeper/test/live.test.mjs`, 5 passing |
| Measured swings, index moves, listing results | Real, from 7 Dec 2026 data | `experiments/measure.mjs`, [EVIDENCE.md](docs/EVIDENCE.md) |
| Devnet deployment | **Pending** | nothing yet |
| Keeper loop that posts samples on chain every hour | **Pending** | nothing yet |
| Trading app | **Pending** | nothing yet |
| Removing the single keeper key (oracle network reading Steam) | **Pending, day-one check** | [DESIGN.md §7](docs/DESIGN.md#7-who-controls-what) |
| Pool value counts unrealised profit and loss | **Not built**: LP share price ignores open PnL | [Limitations](#limitations) |
| Audit | None | — |

## Attack → test

| The abuse | The answer |
|---|---|
| A stranger posts a fake count | `only_the_keeper_can_post_a_sample` |
| The keeper back-dates or pre-dates a sample | `a_sample_for_the_same_hour_or_a_future_hour_is_refused` |
| A bot farm spikes a game for an hour | `a_one_hour_spike_is_held_and_blocks_trading_until_the_next_hour_settles_it` |
| Trading the evening peak | `rolling index cancels a daily cycle` |
| Opening a position the pool could not pay | `a_position_the_pool_cannot_cover_is_refused` |
| An LP running before a big win is paid | `liquidity_backing_open_positions_cannot_be_withdrawn` |
| Liquidating someone who is still healthy | `a_healthy_position_cannot_be_liquidated` |
| Trading on a feed that has stopped | `trading_stops_when_the_index_goes_stale` |

## Limitations

- **One keeper key chooses the samples.** It is limited (one per hour, no back-dating, the breaker, a public second record), not removed.
- **LP share price ignores open profit and loss**, so an LP who sees a big open loss for the pool could exit early. Reserved liquidity limits how much, not whether.
- **A patient bot farm on a big free game** could still move the index over a full day. The listing threshold makes that expensive, not impossible.
- **One position per owner, market and side.** Adding to a position means closing and reopening.
- **No audit.**

## Tech stack

Solana · Anchor 1.2.2 · SPL Token · LiteSVM 0.15 for program tests · Node 20+ (`node --test`) · Steam Web API · SteamCharts.

## Project layout

```
programs/peak/src/lib.rs        the on-chain program
programs/peak/tests/rules.rs    13 rule tests against the compiled program
keeper/src/steam.mjs            Steam and SteamCharts readers
keeper/src/index.mjs            index, cross-check, breaker, listing rule
keeper/test/index.test.mjs      7 unit tests
keeper/test/live.test.mjs       5 tests against the live APIs
experiments/measure.mjs         measures swings, index moves and listings on today's chart
docs/DESIGN.md                  rules, roles, threats, day-one checks
docs/EVIDENCE.md                every figure with its source
docs/PITCH.md                   the full pitch
docs/BUILD.md                   what ships next and when it counts as done
```

## Build plan

See [docs/BUILD.md](docs/BUILD.md): devnet deploy, the hourly keeper loop, the trading app, then the oracle-network feed.

## Tests

| Suite | Runner | Tests |
|---|---|---|
| Program rules | `cargo test -p peak --test rules` | 13 |
| Index unit tests | `node --test keeper/test/index.test.mjs` | 7 |
| Live data | `node --test keeper/test/live.test.mjs` | 5 |
| **Total** | | **25** |

## License

MIT, see [LICENSE](LICENSE).
