<div align="center">

# PEAK

### Go long or short on how many people are playing a game.

[![Stage](https://img.shields.io/badge/stage-live%20on%20devnet,%20app%20not%20built-f59e0b)](#live-status)
![Tests](https://img.shields.io/badge/tests-43%20passing-2ecc71)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow)](LICENSE)
![Stack](https://img.shields.io/badge/Solana%20·%20Anchor%201.2%20·%20Steam%20Web%20API%20·%20Node-14151a)

[![Run it](https://img.shields.io/badge/▶-run%20the%20tests-2563eb)](#-see-it-in-one-command)
[![Honesty table](https://img.shields.io/badge/honesty-status%20table-6b7280)](#whats-real-vs-pending--the-honesty-table)
[![Design](https://img.shields.io/badge/docs-design-111827)](docs/DESIGN.md)
[![Evidence](https://img.shields.io/badge/docs-evidence-111827)](docs/EVIDENCE.md)
[![Pitch](https://img.shields.io/badge/docs-pitch-111827)](docs/PITCH.md)

</div>

> **Status: the program is live on Solana devnet and the keepers have been posting real Steam counts since 7 December 2026, 16:30 UTC.** Program [`4yVXJzrZ…ywv4F`](https://explorer.solana.com/address/4yVXJzrZXAGSrY5ix15JLMP1H6vC5BYuCJv6f95ywv4F?cluster=devnet). Five markets, listed by the listing rule from that hour's Steam chart. A market starts trading once it has 6 accepted hours. Trading works today from the command line (`scripts/trade.mjs`); the web app is not built. The program's rules pass 27 tests in a local Solana VM and the keeper code passes 16, 5 of them against Steam's live data.

Every game on Steam has a public number: how many people are playing it right now. Counter-Strike 2 had 1,069,335 at 15:18 UTC on 7 December 2026. PEAK turns that number into a market. Think a new release is about to take off? Go long. Think a hyped game is dead in two weeks? Go short. Players, streamers and studios argue about this every day. PEAK lets them put a price on it, with leverage, and get out whenever they want.

```
the spot count  = swings 100-800% inside one day as players wake up and go to bed
the PEAK index  = the mean of the last 24 hourly counts, computed on chain: worst 1-hour move 2.6-9.2% over 30 days
```

## Live status

| Surface | Status | The evidence |
|---|---|---|
| On-chain program `programs/peak` (index, pool, positions, funding, liquidation) | **Built, tested locally** | 27 rule tests in `programs/peak/tests/rules.rs`, LiteSVM |
| Index, cross-check, breaker and listing rule `keeper/src/index.mjs` | **Built, tested** | 7 unit tests in `keeper/test/index.test.mjs` |
| Steam and SteamCharts readers `keeper/src/steam.mjs` | **Live** | 5 tests against the real APIs in `keeper/test/live.test.mjs` |
| Risk numbers measured on live data | **Done** | `experiments/measure.mjs`, results in [EVIDENCE.md](docs/EVIDENCE.md#live-data-re-run-experimentsmeasuremjs-to-reproduce-values-move-every-hour) |
| Program on devnet | **Live** | [`4yVXJzrZ…ywv4F`](https://explorer.solana.com/address/4yVXJzrZXAGSrY5ix15JLMP1H6vC5BYuCJv6f95ywv4F?cluster=devnet); addresses and setup transactions in [`deploy/devnet.json`](deploy/devnet.json) |
| Three keepers voting every hour from three sources `keeper/src/run.mjs` | **Live** since 7 Dec 2026 16:30 UTC, pass every 5 minutes on an always-on server | each keeper's votes are on chain, e.g. keeper 0 [`24B7p3yC…CGwh`](https://explorer.solana.com/address/24B7p3yCQ56KEK6wEqDTDqG2R5xjQk5njj27BMCjCGwh?cluster=devnet) |
| Crank for fills and settlements, liquidation bot | **Live** in the same process | `filled` / `settled` / `liquidated` lines in the keeper log |
| Read API for the app (markets, keeper log, audit against SteamCharts) `keeper/src/api.mjs` | **Live** next to the keeper | `GET /api/health`, `/api/markets`, `/api/log`, `/api/audit` |
| Command-line trading `scripts/trade.mjs` | **Built**, used on a local validator and devnet | see [Run it on devnet](#run-it-on-devnet) |
| Full trade lifecycle with live Steam counts | **Done on a local validator** (devnet markets open after 6 hours) | open → keeper fills at the next hour (CS2 long at 988,534.56 = index 987,548 + 0.0999% premium) → close → keeper settles; cancel refunds 19.98 of 20; trader got 161.97 back on 149.85 posted |
| Trading app | **Not built** | nothing yet |

## The 20-second pitch

People already bet on Steam player counts. Prediction markets have run one-off questions like "Will Lost Ark be #1 for peak players on Steam on February 25?" ($41,805 traded). Those are dated yes/no tickets: they close, they disappear, and there is no position to hold, lever or sell.

**PEAK is a perpetual market on the count itself.** One market per game, open all the time. A long earns when the 24-hour player average rises, a short when it falls. A pool of liquidity providers takes the other side and earns fees and funding. Every rule that protects money runs inside the Solana program, not on a server.

The count is public, so a market on it has to stop people trading what they can already see. Three rules do that. **No order fills at the number on your screen:** it fills at the first hourly index posted after you click. **A rise anyone can see is paid for while you hold it:** when today's hours run above the same hours yesterday, the 24-hour average is bound to climb, so longs pay shorts for that climb hour by hour (drift funding). On a month of real Steam data this cut the best chart-reading strategy from +4.58% per trade to +0.33%, under the fees. **Joining the crowded side costs more:** every fill carries a premium set by how far long and short open interest are apart.

## Table of contents

- [Live status](#live-status)
- [The 20-second pitch](#the-20-second-pitch)
- [▶ See it in one command](#-see-it-in-one-command)
- [Run it on devnet](#run-it-on-devnet)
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

The keeper and index tests, including five against Steam's live API (network only, no key, no wallet):

```
$ npm test

> peak@0.1.0 test
> node --test keeper/test/

✔ hourly keeps the last reading of each hour inside the window (0.654ms)
✔ rolling index refuses to quote a thin window (0.099125ms)
✔ rolling index cancels a daily cycle (0.50225ms)
✔ cross-check refuses stale history and disagreeing sources (0.080416ms)
✔ breaker holds a one-hour spike and drops it when the next hour does not confirm (0.068292ms)
✔ breaker accepts a launch spike once the next hour confirms it (0.04375ms)
✔ listing refuses free games that idle accounts could prop up (0.06125ms)
✔ Steam returns a live count for Counter-Strike 2 (94.603417ms)
✔ Steam's top-100 chart lists 100 games (365.931708ms)
✔ store facts mark Counter-Strike 2 as free to play (403.208459ms)
✔ SteamCharts history yields a full 24-hour index for Counter-Strike 2 (319.676291ms)
✔ Steam's live count and the latest SteamCharts hour agree (268.663583ms)
✔ each keeper votes its own source, only for readings taken in that hour (0.393584ms)
✔ a missing or zero reading is no vote (0.06575ms)
✔ a keeper does not vote twice, nor for an hour the chain already closed (0.06775ms)
✔ the audit compares the accepted count with the independent hourly record (0.754584ms)
ℹ tests 16
ℹ suites 0
ℹ pass 16
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 1493.61625
```

The program's rules, run against the compiled program in a local Solana VM (needs the Solana and Anchor toolchains; run `anchor build` first):

```
$ cargo test -p peak --test rules
running 27 tests
test a_keeper_cannot_vote_twice_or_be_a_stranger ... ok
test a_sample_for_the_same_hour_or_a_future_hour_is_refused ... ok
test a_position_the_pool_cannot_cover_is_refused ... ok
test a_lying_keeper_is_outvoted_by_the_median ... ok
test a_one_hour_spike_is_held_and_blocks_trading_until_the_next_hour_settles_it ... ok
test a_healthy_position_cannot_be_liquidated ... ok
test an_order_fills_at_the_next_hours_price_not_the_one_the_trader_saw ... ok
test a_short_is_paid_when_players_leave ... ok
test a_long_is_paid_its_share_of_the_rise_in_players ... ok
test an_lp_cannot_leave_ahead_of_a_loss_the_pool_already_carries ... ok
test an_unfilled_order_can_be_cancelled_for_its_collateral ... ok
test an_unfilled_order_cannot_be_liquidated ... ok
test index_is_the_mean_of_accepted_hourly_samples_once_enough_exist ... ok
test every_listed_market_must_be_counted_when_pricing_lp_shares ... ok
test closing_also_waits_for_the_next_hour ... ok
test one_keeper_alone_cannot_move_the_index ... ok
test joining_the_crowded_side_costs_more_than_joining_first ... ok
test liquidity_backing_open_positions_cannot_be_withdrawn ... ok
test open_interest_is_capped_by_the_player_count ... ok
test one_owner_can_hold_several_positions_in_one_market ... ok
test liquidation_pays_the_liquidator_a_fee_and_returns_the_rest_to_the_trader ... ok
test the_premium_is_capped ... ok
test trading_stops_when_the_index_goes_stale ... ok
test profit_never_exceeds_the_reserve_the_pool_set_aside ... ok
test riding_a_trend_anyone_can_see_earns_about_nothing ... ok
test the_drift_target_ignores_the_daily_cycle ... ok
test the_heavier_side_pays_funding_and_a_balanced_book_pays_none ... ok

test result: ok. 27 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.52s
```

Whether a chart reader can still beat the market, replayed on a month of real hourly data for 15 games (`npm run drift`). Each cell is the average result per trade of going with today-versus-yesterday, filled at the next hour, before the 20 bps round-trip fee and the premium:

```
15 games, 720/720/720/720/720/720/720/720/720/720/720/720/720/720/720 consecutive hours each
chart-reader edge in bps per trade, averaged over games (round-trip fee 20 bps)

no drift funding   rows: trader look-back, columns: hold
             1h     3h     6h    12h    24h
   1h       +42   +119   +221   +376   +458
   3h       +41   +117   +216   +364   +419
   6h       +39   +111   +205   +342   +362
  12h       +36   +102   +187   +295   +263
  24h       +30    +82   +142   +202   +124
worst cell: 458 bps

drift funding   rows: trader look-back, columns: hold
             1h     3h     6h    12h    24h
   1h        +5    +12    +22    +33    -19
   3h        +4    +12    +22    +30    -29
   6h        +4    +11    +20    +26    -42
  12h        +4    +11    +18    +14    -63
  24h        +3     +6     +7     -5    -73
worst cell: 73 bps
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

## Run it on devnet

Everything below sends real devnet transactions to the deployed program. Copy `.env.example` to `.env` and set `SOLANA_RPC_URL=https://api.devnet.solana.com` and `PEAK_TRADER_KEY` (any keypair with a little devnet SOL).

```bash
npm run trade -- markets                        # every market: samples, index, drift target, open interest
npm run trade -- open 730 long 100 2            # 100 test USDC, 2x long Counter-Strike 2; fills after the next hour
npm run trade -- positions                      # pending -> open once the keeper cranks the fill
npm run trade -- close 730 <id>                 # settles at the first price after this hour
npm run trade -- deposit 500                    # provide liquidity at the pool's marked-to-market value
```

Test USDC is a mint the admin controls (`faucet` command, admin key only); the app will hand it out from a page.

To run your own copy from scratch: `anchor build`, deploy, then `npm run setup` (creates the test USDC mint, calls `init_config` with [`deploy/params.devnet.json`](deploy/params.devnet.json), lists games that pass the listing rule on the live chart, funds the keepers, seeds liquidity) and `npm run keeper`. `deploy/keeper-vps.sh` puts the keeper and the read API on a Linux box under pm2.

What one keeper pass looks like on devnet (`/var/log/peak/keeper.jsonl`, trimmed):

```
{"event":"vote","appId":2868840,"hour":499072,"keeper":0,"source":"steam-live","players":79219,"tx":"2oMuaR2j…"}
{"event":"vote","appId":2868840,"hour":499072,"keeper":1,"source":"steam-top-chart","players":81644,"tx":"…"}
{"event":"hour-accepted","appId":2868840,"hour":499072,"sample":79219,"held":0,"samples":1}
```

## What PEAK is NOT

- **Not a bet on who wins a match.** It trades how many people play, not results.
- **Not a yes/no ticket.** There is no expiry; you hold a position and close it when you like.
- **Not a new idea outside games.** Perpetuals on a number nobody can buy (a price index, a rate) are an old tool. What is new here is the number: a game's live audience, with an index built so the daily cycle and idle-account farms cannot be traded.
- **Not on mainnet.** It runs on devnet with test USDC. See the [honesty table](#whats-real-vs-pending--the-honesty-table).

## The problem I set out to solve

A game's player count is the most watched number in gaming. It decides whether a launch was a hit, whether a studio's next game gets funded, and whether a streamer's audience follows. People argue about it all day. The only way to put money behind that view today is a one-off yes/no question that someone has to list, that closes on a date, and that cannot be sold at a fair price halfway.

Two things make the number hard to trade honestly, and both are measured, not guessed:

1. **It swings every day.** Counter-Strike 2's spot count moved 162.6% between its quietest and busiest hour on 7 December; PUBG's moved 800.7%. A market on the raw count pays whoever trades the clock.
2. **It can be farmed.** Free idle games whose rewards sell on the Steam market have sat in Steam's top 10 on bots: about half of one game's count, by its own developer's account, and about two-thirds of another's ([sources](docs/EVIDENCE.md#bots-on-the-chart)).

## What I built

- **An index that cannot be traded on the clock.** The program keeps the last 24 accepted hourly samples and quotes their mean. Over the last 30 days, the worst one-hour move of that mean was 2.64% to 9.21% across the listed games.
- **A breaker for sudden jumps.** A sample more than `max_jump_bps` from the last accepted one (30% in the tests) is held. The next hour either confirms it (a real launch) or drops it (a glitch or a burst of bots). Trading is refused while a sample is held.
- **No fills at the number you can see.** Opening and closing are two steps: you place the order, and it fills at the first index posted after that hour (anyone can crank the fill). Nobody can buy just before an hourly sample they already know is coming.
- **Drift funding for a trend anyone can see.** Each market keeps a target: the 24-hour mean scaled by the last 3 hours against the same 3 hours a day earlier (capped at ±20%). While the target is above the index, longs pay shorts `(target − index) / index` spread over 24 hours; below, shorts pay longs. In `riding_a_trend_anyone_can_see_earns_about_nothing` the index rises from 101,666 to 104,166 while a long is open: a long on the plain mean would have made 2.457 USDC, and with drift funding it made −0.041 USDC, which the short received.
- **Three keepers, two must agree.** An hour counts only when a quorum of keeper keys post values within 5% of their median, and the median is what counts. One lying or broken keeper cannot move the index.
- **Open interest capped by the audience.** A market allows `oi_per_player` of open interest per player in the index (1 USDC in the tests). Faking enough players to move a capped market costs more than the market can pay out.
- **A price that carries expectations.** Each fill pays the index plus a premium equal to the average long-minus-short open interest during the trade divided by `skew_scale`, capped at `max_premium_bps`. The second long into a crowded book pays more than the first; a short into it sells high. In the test, the first long fills at +4.995% and the second at +14.985%.
- **A listing rule against idle farms.** Free games need far more players than paid ones before they can list (500,000 against 50,000 in the measured run): a fake account on a paid game costs a copy. On the 7 December chart it refused all three idle games in the top 25.
- **A pool that can always pay, priced honestly.** Profit on any position is capped at its size, and the pool keeps that much free for every open position. LP shares are priced with every open position marked to market, and every listed market must be passed in, so nobody can leave ahead of a loss the pool already carries or join just after a gain.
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
    P1["post_sample<br/>keeper quorum, 48-hour ring, mean, drift target, held jumps"]
    P2["open / close / liquidate<br/>positions, funding, profit cap"]
    P3["deposit / withdraw<br/>LP pool, reserved liquidity"]
  end
  S1 --> K1
  S2 --> K1
  K2 -->|"one signed vote per keeper per hour"| P1
```

Each keeper reads Steam and checks it against SteamCharts before it signs anything; the only thing that crosses into the chain is one vote per keeper per game per hour, and the program takes the median once a quorum agrees. Everything that moves money (the index, the breaker, positions, the pool's reserve, funding, liquidation) is decided inside the program.

| Instruction | Who | What it does |
|---|---|---|
| `init_config` | admin, once | sets the collateral mint, up to five keeper keys and the quorum, and every risk parameter |
| `list_market` | admin | opens a market for one Steam app ID |
| `post_sample` | keeper | votes one hour's count; once a quorum agrees, the program applies the breaker and recomputes the index and drift target |
| `deposit_liquidity` / `withdraw_liquidity` | anyone | LP tokens in and out at the pool's marked-to-market value; withdrawals only from free liquidity |
| `open_position` | trader | places an order (several per market allowed, by id), long or short, 1x up to `max_leverage_bps` (3x in the tests); locks collateral and the pool's reserve; no price yet |
| `fill_position` | anyone | fills a pending order at the first index after its hour, plus the skew premium |
| `cancel_order` | trader | withdraws an unfilled order; collateral back, open fee kept |
| `close_position` | trader | asks out of a filled position |
| `settle_position` | anyone | pays the owner at the first index after the close request, net of the premium |
| `liquidate` | anyone | closes a position under maintenance margin |

## A trade, step by step

Taken from `a_long_is_paid_its_share_of_the_rise_in_players`:

1. The index sits at 100,000 after three hourly samples.
2. A trader places a 100 USDC long at 2x. The 0.1% fee leaves 99.9 posted and a size of 199.8. The pool sets aside 199.8 as the most this position can win. No price is fixed yet.
3. The next hour comes in at 100,000 and anyone cranks the fill: entry 100,000 plus a premium too small to matter in this test's configuration.
4. Three hours at 130,000. The trader asks out; the hour after that is also 130,000, and the close settles there: eight samples, four at each level, index 115,000, +15%.
5. Only longs were open, so they paid the full funding rate: 1% a day on 199.8 for four hours is 0.333.
6. The trader receives 99.9 + 29.97 − 0.333 = **129.537 USDC**. The test asserts the program paid exactly that, within a few units of rounding.

## Where the guarantee is enforced

| Guarantee | Enforced in | The test that covers it |
|---|---|---|
| Only listed keepers vote, once each per hour, never ahead of the clock | `post_sample` | `a_keeper_cannot_vote_twice_or_be_a_stranger`, `a_sample_for_the_same_hour_or_a_future_hour_is_refused` |
| One keeper cannot move the index; the median of a quorum counts | `quorum_value` | `one_keeper_alone_cannot_move_the_index`, `a_lying_keeper_is_outvoted_by_the_median` |
| No index until enough hours exist | `post_sample` (`min_samples`) | `index_is_the_mean_of_accepted_hourly_samples_once_enough_exist` |
| A sudden jump waits for confirmation and freezes trading | `breaker`, `Market::require_fresh` | `a_one_hour_spike_is_held_and_blocks_trading_until_the_next_hour_settles_it` |
| No trading on an old index | `Market::require_fresh` | `trading_stops_when_the_index_goes_stale` |
| An order fills at the next hour's index, never the one on screen | `fill_position`, `settle_position` | `an_order_fills_at_the_next_hours_price_not_the_one_the_trader_saw`, `closing_also_waits_for_the_next_hour` |
| A rise anyone can see is paid for by whoever rides it | `Market::project`, `Market::accrue_funding`, `value` | `riding_a_trend_anyone_can_see_earns_about_nothing`, `the_drift_target_ignores_the_daily_cycle` |
| Joining the crowded side costs more, within a cap | `fill_price` | `joining_the_crowded_side_costs_more_than_joining_first`, `the_premium_is_capped` |
| An unfilled order can be withdrawn and cannot be liquidated | `cancel_order`, `liquidate` | `an_unfilled_order_can_be_cancelled_for_its_collateral`, `an_unfilled_order_cannot_be_liquidated` |
| The pool can always pay a winner | `open_position` reserve, `value` cap | `a_position_the_pool_cannot_cover_is_refused`, `profit_never_exceeds_the_reserve_the_pool_set_aside` |
| LPs cannot pull money open positions may need, or leave ahead of an open loss | `withdraw_liquidity`, `pool_value`, `load_markets` | `liquidity_backing_open_positions_cannot_be_withdrawn`, `an_lp_cannot_leave_ahead_of_a_loss_the_pool_already_carries`, `every_listed_market_must_be_counted_when_pricing_lp_shares` |
| A market cannot grow bigger than its audience | `open_position` (`oi_per_player`) | `open_interest_is_capped_by_the_player_count` |
| One trader can hold several positions in one market | `open_position` (`id`) | `one_owner_can_hold_several_positions_in_one_market` |
| Liquidation only below maintenance; the trader keeps the rest | `liquidate` | `a_healthy_position_cannot_be_liquidated`, `liquidation_pays_the_liquidator_a_fee_and_returns_the_rest_to_the_trader` |
| Funding is zero when balanced and charged to the heavier side | `Market::accrue_funding` | `the_heavier_side_pays_funding_and_a_balanced_book_pays_none` |
| The daily cycle cancels out | `rollingIndex` (keeper) and the on-chain mean | `rolling index cancels a daily cycle` |

## What the index measures

The mean of the last 24 accepted hourly counts of players **in the game** (Steam's `GetNumberOfCurrentPlayers`), each the median of the keepers' votes for that hour. Before posting, the keeper requires Steam's live count to sit within a set gap of SteamCharts' latest hourly point, which is a separate public record of the same counter. That second record is what anyone can use afterwards to check every sample the keeper posted.

## Engineering decisions & the traps that taught me something

- **The live count is the wrong number to trade.** I started with the spot count, then measured a day of it: 100-800% swings between night and evening. A 24-hour mean kills that, and the test `rolling index cancels a daily cycle` proves it on a 50% sine-wave day.
- **Bots made me split the listing rule by price.** The top-100 chart had three idle games in the top 25. A paid/free split refused all three without a hand-kept blocklist, and it also refused some real free games. I took that cost.
- **The breaker had to let launches through.** A plain "refuse big jumps" rule would freeze the market on exactly the day people want to trade it. Holding the jump for one hour and accepting it if the next hour agrees separates a launch from a glitch.
- **A public number needs a price, not just an index.** My first version filled every trade at the index. Asked "isn't it just reading the number?", I checked and it was worse: the 24-hour mean lags, so its next hour is partly computable, and a known Steam sale would be free money for anyone who longed first. Fills now wait for the next hour and a skew premium makes the crowded side pay. That was still not enough: replaying a month of real data showed a chart reader making +4.58% per trade. I first tried trading a projected price instead of the mean; it over-shot the other way (−5.9% at a day's hold, because short trends fade). What worked is the textbook perpetual answer: keep settling on the mean and charge the predictable drift as funding. Worst cell 458 → 73 bps, and I fitted the two settings on the first half of the month before checking them on the second.
- **Profit is capped so the pool never runs dry.** A game can 10x its audience. Without a cap, one lucky long could drain the pool. With it, every open position has its maximum payout set aside.
- **The program crashed before a single test failed.** Adding the drift fields pushed several instructions over Solana's 4 KB stack frame; the symptoms were a divide-by-zero in code that could not divide by zero and an access violation on cancel. Boxing the large accounts fixed every one.
- **Funding was off by a factor I wrote down wrong, not the program.** My first test expected 129.85 back; the program paid 129.62. The difference was three hours of funding I had forgotten. The test now states the funding line explicitly.

## What's real vs pending — the honesty table

| Item | Status | Proof |
|---|---|---|
| Program logic: keeper quorum, index, breaker, next-hour fills, drift funding, skew premium, open-interest cap, pool, positions, funding, liquidation | Real, tested in a local Solana VM | `programs/peak/tests/rules.rs`, 27 passing |
| Chart readers no longer beat the market (worst 458 → 73 bps) | Real, replayed on a month of Steam history for 15 games | `experiments/drift.mjs` |
| Index math, cross-check, breaker, listing rule (keeper side) | Real, tested | `keeper/test/index.test.mjs`, 7 passing |
| Reading Steam and SteamCharts | Real, tested against the live APIs | `keeper/test/live.test.mjs`, 5 passing |
| Measured swings, index moves, listing results | Real, from 7 Dec 2026 data | `experiments/measure.mjs`, [EVIDENCE.md](docs/EVIDENCE.md) |
| Devnet deployment | Real, live | [`deploy/devnet.json`](deploy/devnet.json), program [`4yVXJzrZ…ywv4F`](https://explorer.solana.com/address/4yVXJzrZXAGSrY5ix15JLMP1H6vC5BYuCJv6f95ywv4F?cluster=devnet) |
| Keepers voting every hour, crank, liquidation bot | Real, live on an always-on server since 7 Dec 2026 16:30 UTC | votes on chain from the three keeper keys in `deploy/devnet.json` |
| Keeper logic: which source each keeper votes, no double votes, audit | Real, tested | `keeper/test/sources.test.mjs`, 4 passing |
| Trading app | **Pending** | nothing yet; `scripts/trade.mjs` sends the same instructions |
| Independent keeper operators (quorum code is built; today all keys would be run by me) | **Pending, day-one check** | [DESIGN.md §7](docs/DESIGN.md#7-who-controls-what) |
| Pool value counts unrealised profit and loss | Real, tested | `an_lp_cannot_leave_ahead_of_a_loss_the_pool_already_carries` |
| Audit | None | — |

## Attack → test

| The abuse | The answer |
|---|---|
| A stranger posts a fake count | `a_keeper_cannot_vote_twice_or_be_a_stranger` |
| One keeper lies | `a_lying_keeper_is_outvoted_by_the_median` |
| The keeper back-dates or pre-dates a sample | `a_sample_for_the_same_hour_or_a_future_hour_is_refused` |
| A bot farm spikes a game for an hour | `a_one_hour_spike_is_held_and_blocks_trading_until_the_next_hour_settles_it` |
| Trading the evening peak | `rolling index cancels a daily cycle` |
| Buying just before an hourly sample you can already predict | `an_order_fills_at_the_next_hours_price_not_the_one_the_trader_saw` |
| Riding a rise the chart already shows | `riding_a_trend_anyone_can_see_earns_about_nothing` |
| Faking players to move a big position | `open_interest_is_capped_by_the_player_count` |
| Everyone piling in before a known sale or patch | `joining_the_crowded_side_costs_more_than_joining_first` |
| Opening a position the pool could not pay | `a_position_the_pool_cannot_cover_is_refused` |
| An LP running before a big win is paid | `liquidity_backing_open_positions_cannot_be_withdrawn`, `an_lp_cannot_leave_ahead_of_a_loss_the_pool_already_carries` |
| Liquidating someone who is still healthy | `a_healthy_position_cannot_be_liquidated` |
| Trading on a feed that has stopped | `trading_stops_when_the_index_goes_stale` |

## Limitations

- **The devnet index starts after 6 hours, not 24.** So the markets could trade before the submission deadline, devnet requires 6 accepted hours (`min_samples` in `deploy/params.devnet.json`). Until 24 hours exist, the index is the mean of fewer hours and still carries part of the daily cycle. The drift target needs 27 hours of history; until then it equals the index.
- **In practice two Steam services carry the vote.** SteamCharts' newest hourly point is usually about 70 minutes old, so keeper 2 rarely has a reading inside the hour being voted, and the 2-of-3 quorum is met by Steam's per-game count and Steam's top-100 chart. They are separate Steam services and differed by up to 8% in testing (tolerance 10%), but both come from Steam. SteamCharts is still checked after every hour (`audit` lines).
- **The keepers are mine for now.** The quorum code is built and tested, but until other people run keeper keys, three keys run by one person are one point of trust. Every vote is public and SteamCharts is a second record anyone can check against.
- **Some predictability is left.** After drift funding, the best chart-reading strategy on a month of data makes up to 0.33% before fees (under the 0.2% round-trip fee plus premium), and a contrarian who holds a full day against yesterday's trend makes up to 0.73%. The funding settings were fitted on one month of 15 games.
- **A patient bot farm on a big free game** could still move the index over a full day. The listing threshold and the open-interest cap make that cost more than it can win, on the measured numbers; not impossible.
- **Skew funding owed to the pool is not counted in the LP share price**, which undervalues the pool slightly. That favours existing LPs over new ones, never the other way.
- **No audit.**

## Tech stack

Solana · Anchor 1.2.2 · SPL Token · LiteSVM 0.15 for program tests · Node 20+ (`node --test`) · Steam Web API · SteamCharts.

## Project layout

```
programs/peak/src/lib.rs        the on-chain program
programs/peak/tests/rules.rs    27 rule tests against the compiled program
keeper/src/steam.mjs            Steam and SteamCharts readers
keeper/src/index.mjs            index, cross-check, breaker, listing rule
keeper/test/index.test.mjs      7 unit tests
keeper/test/live.test.mjs       5 tests against the live APIs
experiments/measure.mjs         measures swings, index moves and listings on today's chart
experiments/drift.mjs           replays real history to check whether chart readers beat the market
keeper/src/run.mjs              the keeper: three keys vote, crank fills and settlements, liquidate
keeper/src/sources.mjs          which source each keeper votes; the SteamCharts audit
keeper/src/chain.mjs            PDAs, reads and instructions for the program
keeper/src/api.mjs              read-only API: markets, keeper log, audit
keeper/idl/peak.json            the program's interface
keeper/test/sources.test.mjs    4 keeper-logic tests
scripts/setup.mjs               idempotent cluster setup: mint, config, markets, keepers, seed liquidity
scripts/trade.mjs               trade from the command line
deploy/params.devnet.json       the risk parameters live on devnet
deploy/devnet.json              every devnet address and setup transaction
deploy/keeper-vps.sh            ships keeper + API to a Linux box under pm2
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
| Program rules | `cargo test -p peak --test rules` | 27 |
| Index unit tests | `node --test keeper/test/index.test.mjs` | 7 |
| Live data | `node --test keeper/test/live.test.mjs` | 5 |
| Keeper logic | `node --test keeper/test/sources.test.mjs` | 4 |
| **Total** | | **43** |

## License

MIT, see [LICENSE](LICENSE).
