<div align="center">

# PEAK

### Go long or short on how many people are playing a game.

[![Stage](https://img.shields.io/badge/stage-live%20on%20devnet%20·%20console%20live-2ecc71)](#live-status)
[![Tests](https://img.shields.io/badge/tests-133%20passing-2ecc71)](#tests)
[![CI](https://github.com/subheeksh5599/peak/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/subheeksh5599/peak/actions/workflows/tests.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow)](LICENSE)
![Stack](https://img.shields.io/badge/Solana%20·%20Anchor%201.2%20·%20React%2019%20·%20Steam%20Web%20API-14151a)

[![Open the console](https://img.shields.io/badge/▶-open%20the%20console-2563eb)](https://peak-beta-jade.vercel.app/app/)
[![Try it](https://img.shields.io/badge/try%20it-in%203%20minutes-2563eb)](#try-it-in-3-minutes)
[![Honesty table](https://img.shields.io/badge/honesty-status%20table-6b7280)](#whats-real-vs-pending--the-honesty-table)
[![Design](https://img.shields.io/badge/docs-design-111827)](docs/DESIGN.md)
[![Evidence](https://img.shields.io/badge/docs-evidence-111827)](docs/EVIDENCE.md)
[![Pitch](https://img.shields.io/badge/docs-pitch-111827)](docs/PITCH.md)

</div>

> **Status: live on Solana devnet, and anyone with a wallet can trade it at https://peak-beta-jade.vercel.app/app/.** Eight markets are listed. Five (Counter-Strike 2, Dota 2, Rust, Wallpaper Engine, Slay the Spire 2) have been open since about 22:00 UTC on 7 December 2026, once each had 6 accepted hours; Call of Duty, Cyberpunk 2077 and GTA V Enhanced were listed at 05:00 UTC on 8 December and are warming up. Cyberpunk 2077 and GTA V Enhanced are also paused for a Steam sale the keepers read off the store. Three keepers have posted Steam's player counts every hour since 16:30 UTC that day. The console hands out test USDC, places and closes orders, and moves pool liquidity, all against program [`4yVXJzrZ…ywv4F`](https://explorer.solana.com/address/4yVXJzrZXAGSrY5ix15JLMP1H6vC5BYuCJv6f95ywv4F?cluster=devnet). 133 tests pass: 32 program rules in a local Solana VM, 90 keeper and server tests (10 of them against Steam's live data) and 11 console tests.

Every game on Steam has a public number: how many people are playing it right now. Counter-Strike 2 had 1,069,335 at 15:18 UTC on 7 December 2026. PEAK turns that number into a market. Think a new release is about to take off? Go long. Think a hyped game is dead in two weeks? Go short. Players, streamers and studios argue about this every day. PEAK lets them put a price on it, with leverage, and get out whenever they want.

```
the spot count  = swings 100-800% inside one day as players wake up and go to bed
the PEAK index  = the mean of the last 24 hourly counts, computed on chain: worst 1-hour move 2.6-9.2% over 30 days
```

## Live status

| Surface | Status | The evidence |
|---|---|---|
| Trading console (`app/`) | **Live** at [peak-beta-jade.vercel.app/app/](https://peak-beta-jade.vercel.app/app/) | Markets, market page with chart and order ticket, Positions, Pool, Keepers; console trades on devnet with transaction links in [EVIDENCE.md](docs/EVIDENCE.md#trades-through-the-console-on-devnet-7-8-dec-2026) |
| Site on Vercel (`web/`) | **Live**: landing at [/](https://peak-beta-jade.vercel.app), console at `/app/` | `/api/*` is rewritten to the backend box (`web/vercel.json`); the landing's dotted grid guides, dot patterns and scrolling stack ticker were removed on 8 Dec |
| Program on devnet | **Live** | [`4yVXJzrZ…ywv4F`](https://explorer.solana.com/address/4yVXJzrZXAGSrY5ix15JLMP1H6vC5BYuCJv6f95ywv4F?cluster=devnet); addresses and setup transactions in [`deploy/devnet.json`](deploy/devnet.json) |
| Eight markets | **Five open** since about 22:00 UTC, 7 Dec 2026; **three warming up** since 05:00 UTC, 8 Dec | at 05:07 UTC on 8 Dec: CS2, Dota 2, Rust, Wallpaper Engine, Slay the Spire 2 open with 14 accepted hours; Call of Duty 1/6 hours; Cyberpunk 2077 and GTA V Enhanced 1/6 hours and paused for a Steam event (`curl -s https://peak-beta-jade.vercel.app/api/markets`) |
| Event pause `post_event` | **Live** since the 8 Dec 04:58 UTC upgrade | Cyberpunk 2077 (70% off) paused until 12 Dec 01:00 UTC, GTA V Enhanced (50% off) until 18 Dec 18:00 UTC, all three keepers voting; six transactions in [EVIDENCE.md](docs/EVIDENCE.md#event-pause-on-devnet-8-dec-2026) |
| Keyless check `npm run verify` | **Runs against devnet** with no key | all 8 quoted indexes matched their rebuild at 05:08 UTC on 8 Dec; output in [Check the keepers yourself](#check-the-keepers-yourself) |
| Three keepers voting every hour `keeper/src/run.mjs` | **Live** since 7 Dec 2026 16:30 UTC, one pass every 5 minutes | keeper 0: Steam's per-game count; keeper 1: Steam's top-100 chart; keeper 2: the Steam Community hub's in-game count. Every vote is on chain, e.g. keeper 0 [`24B7p3yC…CGwh`](https://explorer.solana.com/address/24B7p3yCQ56KEK6wEqDTDqG2R5xjQk5njj27BMCjCGwh?cluster=devnet) |
| SteamCharts audit | **Live**: one `audit` line per closed hour | Keepers page, "SteamCharts after" column; `GET /api/audit` |
| Crank for fills and settlements | **Live** in the keeper process | first devnet fills at 03:03 UTC and settlements at 04:04 UTC on 8 Dec, transactions in [EVIDENCE.md](docs/EVIDENCE.md#trades-through-the-console-on-devnet-7-8-dec-2026) |
| Liquidation bot | **Live, fired on devnet** 8 Dec 11:03 UTC ([`FH5zLpQL…vRLCvMyn`](https://explorer.solana.com/tx/FH5zLpQLbvRc1ypSKXXnjmq15Lh4zPScJrihXoFxaPjY8takiyraHfntPicSVDKUc6ACAK3Vsm5qStkvRLCvMyn?cluster=devnet)) | simulates every filled position each pass and sends the ones the program accepts |
| Read API `keeper/src/api.mjs` | **Live** | [`/api/health`](https://peak-beta-jade.vercel.app/api/health), [`/api/markets`](https://peak-beta-jade.vercel.app/api/markets), `/api/pool`, `/api/positions`, `/api/history`, `/api/log`, `/api/audit`, `/api/config` |
| Test-USDC faucet `keeper/src/faucet.mjs` | **Live** | [`GET /api/faucet`](https://peak-beta-jade.vercel.app/api/faucet): 1,000 test USDC and 0.02 SOL per claim, 0.5 SOL a day in total |
| CI `.github/workflows/tests.yml` | **Green**: three jobs (keeper, program, console) | [run 47915569444](https://github.com/subheeksh5599/peak/actions/runs/47915569444) |
| Risk numbers measured on live data | **Done** | `experiments/measure.mjs`, `experiments/drift.mjs`, results in [EVIDENCE.md](docs/EVIDENCE.md#live-data-re-run-experimentsmeasuremjs-to-reproduce-values-move-every-hour) |

## The 20-second pitch

People already bet on Steam player counts. Prediction markets have run one-off questions like "Will Lost Ark be #1 for peak players on Steam on February 25?" ($41,805 traded). Those are dated yes/no tickets: they close, they disappear, and there is no position to hold, lever or sell.

**PEAK is a perpetual market on the count itself.** One market per game, open all the time. A long earns when the 24-hour player average rises, a short when it falls. A pool of liquidity providers takes the other side and earns fees and funding. Every rule that protects money runs inside the Solana program, not on a server.

The count is public, so a market on it has to stop people trading what they can already see. Three rules do that. **No order fills at the number on your screen:** it fills at the first hourly index posted after you click. **A rise anyone can see is paid for while you hold it:** when today's hours run above the same hours yesterday, the 24-hour average is bound to climb, so longs pay shorts for that climb hour by hour (drift funding). On a month of real Steam data this cut the best chart-reading strategy from +4.58% per trade to +0.33%, under the fees. **Joining the crowded side costs more:** every fill carries a premium set by how far long and short open interest are apart.

## One trader, one morning

Maya is an illustration, not a real user. Every number below is real: these are the devnet trades my own test wallet made through the console on 8 December 2026, with each transaction in [EVIDENCE.md](docs/EVIDENCE.md#trades-through-the-console-on-devnet-7-8-dec-2026).

Maya streams Counter-Strike 2 and thinks its crowd is about to grow. At 02:36 UTC she goes long with 100 test USDC at 2x. Long means she gains if the 24-hour average of players rises; 2x means every 1% move counts double. The 0.1% fee leaves 99.90 behind the bet. The order does not fill at the number on her screen. It fills at 03:03 UTC at 763,952.43, the first average posted after she clicked. She closes at 03:07, and the close pays out at the next hour's average, 739,107. The average fell 3.2%, so she gets 93.21 back.

Her friend Theo thinks Slay the Spire 2 is fading and goes short with 50 at 3x. It fills at 59,426.44, the average rises 2.0%, and he gets 46.93 back. Both called it wrong. Both got out when they chose, and the program paid each of them what its own maths said.

Then Maya sees Cyberpunk 2077 at 70% off on the Steam store and wants to go long on the sale crowd. She can't. The keepers read the same discount and voted a pause, so the program refuses new positions on Cyberpunk until 01:00 UTC on 12 December, a day after the sale ends. Everyone could see that jump coming, and the pool should not pay whoever clicks first. Anyone already in can still close.

## Table of contents

- [Live status](#live-status)
- [The 20-second pitch](#the-20-second-pitch)
- [One trader, one morning](#one-trader-one-morning)
- [Try it in 3 minutes](#try-it-in-3-minutes)
- [Screenshots](#screenshots)
- [▶ See it in one command](#-see-it-in-one-command)
- [Check the keepers yourself](#check-the-keepers-yourself)
- [Run it on devnet from the command line](#run-it-on-devnet-from-the-command-line)
- [Run it locally](#run-it-locally)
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
- [The app](#the-app)
- [Limitations](#limitations)
- [Security](#security)
- [Tech stack](#tech-stack)
- [Project layout](#project-layout)
- [How I'd deploy it](#how-id-deploy-it)
- [Tests](#tests)
- [Credits](#credits)
- [License](#license)

## Try it in 3 minutes

You need a Solana wallet (Phantom, Solflare or Backpack) set to devnet, and nothing else.

| Open this | What you see |
|---|---|
| [peak-beta-jade.vercel.app/app/](https://peak-beta-jade.vercel.app/app/) | the eight markets with last hour's count, the 24-hour index and open interest; Cyberpunk 2077 and GTA V Enhanced show "Paused for a Steam event" |
| [Keepers page](https://peak-beta-jade.vercel.app/app/#/keepers) | every keeper vote, hour by hour, each linked to its devnet transaction, with SteamCharts' number for the same hour beside it |
| [/api/markets](https://peak-beta-jade.vercel.app/api/markets) | the same market data as JSON, read from the chain, with `pausedUntilHour` and `pauseReason` |
| [The program on the explorer](https://explorer.solana.com/address/4yVXJzrZXAGSrY5ix15JLMP1H6vC5BYuCJv6f95ywv4F?cluster=devnet) | every vote, order and fill as it lands |

Then trade:

1. Click **Connect wallet** (top right) and approve.
2. Click **Get test USDC**. The faucet sends 1,000 test USDC, plus 0.02 SOL for fees if the wallet has less than that.
3. On **Markets**, pick a game, e.g. Counter-Strike 2.
4. Choose **Long: players rise** or **Short: players leave**, type the collateral, drag **Leverage** (1x to 3x). The ticket shows the fee, size, the hour it **Fills at**, the price it would be **Liquidated near** and the **Most it can win**.
5. Click **Go long Counter-Strike 2** and sign. The console first simulates the transaction; if the program would refuse it, you see the program's own error and nothing is sent. A sent order shows "Long order placed: fills at the 03:00 UTC price" (the next hour).
6. Open **Positions**. The order is pending until the keeper posts the next hour, then it shows entry, mark, profit, worth and **Liquidated at**. **Cancel** a pending order (collateral back, fee kept) or **Close** an open one (it pays out at the next hour's index).
7. On **Pool**, **Deposit** test USDC for pool shares at the pool's marked-to-market price, or **Withdraw**.

If something is off: the faucet gives each wallet one claim per 24 hours and each address three a day, and stops sending SOL after 0.5 SOL in a day (test USDC still flows). An order placed late in an hour fills a few minutes after the next hour starts, when the keepers' pass lands.

## Screenshots

Captured from the live console at 02:40 UTC on 8 December 2026 (files in `docs/screens/`).

**Markets**: five of five open, pool value 100,200.17 test USDC, last hour posted 02:00 UTC. Counter-Strike 2 at 473,523 players that hour against a 24-hour index of 790,129.

![Markets page](docs/screens/markets.png)

**Counter-Strike 2**: hourly counts since 16:00 UTC with the index line, and the order ticket. 100 test USDC at 2x is a size of 199.8, fills at the 03:00 UTC index, liquidated near 474,077.

![Counter-Strike 2 market page](docs/screens/market.png)

**Pool**: 100,350.02 in the vault, 149.85 of traders' collateral and 349.65 set aside for the most the two open orders can win, leaving 99,850.52 free to withdraw.

![Pool page](docs/screens/pool.png)

## ▶ See it in one command

The keeper, event rule, verify, faucet, read API and static-server tests, including ten against Steam's live services (network only, no key, no wallet):

```
$ npm test

> peak@0.1.0 test
> node --test 'keeper/test/*.test.mjs'

✔ tail: missing file is empty (0.489666ms)
✔ tail: newest `limit` lines, newest last, junk lines skipped (0.287666ms)
✔ tail: the line cut by the read window is dropped, even when the fragment parses (0.1655ms)
✔ scan: every matching line of the whole file (0.227583ms)
✔ paramsOut: numbers stay numbers, big values become strings, keepers trimmed to keeperCount (0.87725ms)
✔ marketOut: warming up until the first index, with n/m hours (0.171458ms)
✔ marketOut: a held jump pauses trading (0.087833ms)
✔ marketOut: a quorum pause for a Steam event closes new positions, one keeper alone does not (0.141208ms)
✔ marketOut: open while the index is fresh, stale after maxStalenessSecs (0.09225ms)
✔ marketOut: listing name or a fallback, strings for money, OI cap = index * oiPerPlayer (0.111167ms)
▶ HTTP routes
  ✔ health: ok when the last pass is recent (7.892417ms)
  ✔ history: accepted and held hours for one app only (1.287292ms)
  ✔ history: 400 without appId (0.685958ms)
  ✔ audit: one app, or every app without appId (0.992791ms)
  ✔ log: passes filtered out, limit applied before the filter (0.956417ms)
  ✔ positions: 400 for a bad or missing owner (0.978583ms)
  ✔ markets: read from the chain once, then cached (1.608292ms)
  ✔ 405 for POST, 204 for OPTIONS, 404 for an unknown route (1.519292ms)
✔ HTTP routes (18.039125ms)
✔ HTTP: chain failures are 502, health not ok when the log is silent (2.513917ms)
✔ HTTP: positions are read from the chain once per cache window, whichever owner asks (2.223291ms)
✔ a game at full price calls for no pause (0.387417ms)
✔ a shallow discount is left to the market (0.468875ms)
✔ a deep discount pauses until a day after it ends (0.237291ms)
✔ a free weekend pauses until a day after it ends, even on a free game listing rule (0.04525ms)
✔ a free weekend that already ended calls for nothing (0.040875ms)
✔ a paid game that turns free-to-play pauses for the longest the program allows (0.035916ms)
✔ a pause is capped at what the program accepts (0.036542ms)
✔ a keeper only raises its own vote, so an ended sale never cuts its tail short (0.045542ms)
✔ the market is paused only as long as a quorum of keepers agree (mirrors the program) (0.071ms)
✔ a wallet claims once a day (0.377ms)
✔ one address cannot claim for many wallets (0.065834ms)
✔ SOL stops at the daily cap; test USDC still flows (0.246458ms)
✔ a wallet that already has fee money gets no SOL (0.047625ms)
✔ behind the proxy the address is the entry the proxy appended, not one the client wrote (0.064166ms)
✔ expired wallet locks are dropped at the day boundary; live ones stay (0.053625ms)
✔ the state file is replaced whole (0.55125ms)
✔ a failed SOL send still counts the claim, so the wallet cannot mint again (0.255875ms)
✔ a failed mint records nothing (0.073417ms)
✔ a full claim sends SOL and counts it (0.089458ms)
✔ IPv6 addresses count per /64, so one connection cannot rotate through its prefix (0.231ms)
✔ claims run one at a time and a full queue answers 503 instead of growing (0.14625ms)
✔ hourly keeps the last reading of each hour inside the window (0.499291ms)
✔ rolling index refuses to quote a thin window (0.092541ms)
✔ rolling index cancels a daily cycle (0.457375ms)
✔ cross-check refuses stale history and disagreeing sources (0.06225ms)
✔ breaker holds a one-hour spike and drops it when the next hour does not confirm (0.054083ms)
✔ breaker accepts a launch spike once the next hour confirms it (0.033833ms)
✔ listing refuses free games that idle accounts could prop up (0.0435ms)
✔ Steam returns a live count for Counter-Strike 2 (414.115167ms)
✔ Steam's top-100 chart lists 100 games (554.824042ms)
✔ store facts mark Counter-Strike 2 as free to play (661.768667ms)
✔ SteamCharts history yields a full 24-hour index for Counter-Strike 2 (337.862458ms)
✔ Steam's live count and the latest SteamCharts hour agree (278.869083ms)
✔ Steam Community hub counts players in game for app 730, within 10% of Steam live (523.65625ms)
✔ Steam Community hub counts players in game for app 570, within 10% of Steam live (1606.4935ms)
✔ Steam Community hub counts players in game for app 252490, within 10% of Steam live (459.098375ms)
✔ Steam Community hub counts players in game for app 431960, within 10% of Steam live (405.554958ms)
✔ Steam Community hub counts players in game for app 2868840, within 10% of Steam live (1428.431958ms)
✔ scan reads logrotate copies oldest first, then the live file (2.257916ms)
✔ scan still reads the rotated copies while the live file is missing (0.639875ms)
✔ recent reaches into yesterday when the live file was just truncated (0.893083ms)
✔ fill price matches the program on the first local fill (CS2 long, 988,534.560452) (0.319792ms)
✔ fill price matches the rule tests: crowded side pays more, premium capped (0.05425ms)
✔ a long is valued as the rule test pays it: 129.537 USDC after +15% and four hours of funding (1.450542ms)
✔ drift funding: a long pays while the target sits above the index (0.1145ms)
✔ the liquidation price is where equity meets maintenance (0.236458ms)
✔ pool value subtracts what open positions are winning (0.155083ms)
✔ / serves the landing page as html (8.842042ms)
✔ /app redirects to /app/, which serves the console (1.492792ms)
✔ unknown files are 404 (0.402292ms)
✔ path traversal out of the root is 403 (0.880209ms)
✔ a sibling directory sharing the root prefix is not served (0.365875ms)
✔ a malformed escape is a 400, and the server keeps serving (0.637ms)
✔ /api/* is forwarded to the API with query, client address and status (7.566209ms)
✔ /api/faucet POST goes to the faucet with its body; upstream status passes through (2.262708ms)
✔ an unreachable upstream is a 502 (0.865708ms)
✔ each keeper votes its own source, only for readings taken in that hour (0.762291ms)
✔ the vote order rotates each hour, so every source is in the deciding pair two hours in three (1.351667ms)
✔ the community hub count is parsed from the page, or null when the page shows none (0.278583ms)
✔ a missing or zero reading is no vote (0.0855ms)
✔ a keeper does not vote twice, nor for an hour the chain already closed (0.103958ms)
✔ the audit compares the accepted count with the independent hourly record (0.159167ms)
✔ a restart reseeds the audited hours from the log, newest hour per app (0.196166ms)
✔ samples come back newest first, as the program reads them (0.4905ms)
✔ the rebuilt index matches the quoted one when the samples are honest (0.852875ms)
✔ a quoted index that does not follow from its samples is caught (0.057625ms)
✔ below min samples the program quotes nothing, and so does the rebuild (0.0495ms)
✔ only the last 24 hours count, with the oldest dropped (0.063792ms)
✔ every stored hour is compared with SteamCharts for that hour (0.074458ms)
ℹ tests 90
ℹ suites 0
ℹ pass 90
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 6726.483042
```

The console's unit tests (number formats, and how a program refusal is turned into a message):

```
$ cd app && npm test

> peak-app@0.1.0 test
> node --test 'test/*.test.mjs'

✔ usdc: base units to two decimals with separators, dash for missing (7.693792ms)
✔ signedUsdc: explicit sign with a real minus, never −0.00 (0.14525ms)
✔ players: whole numbers with separators, dash on 0 and null (0.066209ms)
✔ price: players x 1e6 shown as players with two decimals (0.05975ms)
✔ pct: signed with a real minus, zero unsigned, never −0.00% (0.054041ms)
✔ bps, hourLabel, ago, short (0.510833ms)
✔ an Anchor error becomes its message and code (0.363292ms)
✔ an error line without a message falls back to the whole line (0.080208ms)
✔ insufficient funds or lamports reads as a balance problem (0.067375ms)
✔ the first Error Code line wins over an insufficient-funds line (0.035042ms)
✔ no logs: the raw error, as given or as JSON, with no code (0.228167ms)
ℹ tests 11
ℹ suites 0
ℹ pass 11
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 55.214417
```

The program's rules, run against the compiled program in a local Solana VM (needs the Solana and Anchor toolchains; run `anchor build` first):

```
$ cargo test -p peak --test rules
running 32 tests
test a_sample_for_the_same_hour_or_a_future_hour_is_refused ... ok
test a_keeper_cannot_vote_twice_or_be_a_stranger ... ok
test a_lying_keeper_is_outvoted_by_the_median ... ok
test a_position_the_pool_cannot_cover_is_refused ... ok
test a_quorum_pauses_new_positions_around_a_steam_event ... ok
test a_healthy_position_cannot_be_liquidated ... ok
test a_one_hour_spike_is_held_and_blocks_trading_until_the_next_hour_settles_it ... ok
test a_pause_holds_back_fills_but_never_exits ... ok
test a_pause_ends_on_its_hour_or_when_a_keeper_withdraws ... ok
test a_long_is_paid_its_share_of_the_rise_in_players ... ok
test a_short_is_paid_when_players_leave ... ok
test an_order_fills_at_the_next_hours_price_not_the_one_the_trader_saw ... ok
test an_unfilled_order_cannot_be_liquidated ... ok
test an_unfilled_order_can_be_cancelled_for_its_collateral ... ok
test an_lp_cannot_leave_ahead_of_a_loss_the_pool_already_carries ... ok
test index_is_the_mean_of_accepted_hourly_samples_once_enough_exist ... ok
test every_listed_market_must_be_counted_when_pricing_lp_shares ... ok
test closing_also_waits_for_the_next_hour ... ok
test joining_the_crowded_side_costs_more_than_joining_first ... ok
test one_keeper_alone_cannot_move_the_index ... ok
test liquidity_backing_open_positions_cannot_be_withdrawn ... ok
test one_keeper_alone_cannot_pause_a_market ... ok
test only_keepers_pause_and_never_for_more_than_two_weeks ... ok
test open_interest_is_capped_by_the_player_count ... ok
test one_owner_can_hold_several_positions_in_one_market ... ok
test liquidation_pays_the_liquidator_a_fee_and_returns_the_rest_to_the_trader ... ok
test trading_stops_when_the_index_goes_stale ... ok
test the_premium_is_capped ... ok
test profit_never_exceeds_the_reserve_the_pool_set_aside ... ok
test riding_a_trend_anyone_can_see_earns_about_nothing ... ok
test the_drift_target_ignores_the_daily_cycle ... ok
test the_heavier_side_pays_funding_and_a_balanced_book_pays_none ... ok

test result: ok. 32 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.42s
```

### Check the keepers yourself

The three keepers are mine, so don't take their numbers on trust. `scripts/verify.mjs` needs no key and no server of mine: it reads every market from the chain, rebuilds each index from the hourly samples the program stores, and compares every stored hour with SteamCharts' own record. It exits 1 if a quoted index does not follow from its samples. Run at 05:08 UTC on 8 December 2026 (the same output again at 05:15):

```
$ SOLANA_RPC_URL=https://api.devnet.solana.com node scripts/verify.mjs
{"appId":570,"quoted":663324,"rebuilt":663324,"indexMatches":true,"hoursOnChain":14,"hoursAudited":13,"meanGap":0.0345,"worstGap":0.1618}
{"appId":730,"quoted":719838,"rebuilt":719838,"indexMatches":true,"hoursOnChain":14,"hoursAudited":13,"meanGap":0.0302,"worstGap":0.0795}
{"appId":252490,"quoted":86521,"rebuilt":86521,"indexMatches":true,"hoursOnChain":14,"hoursAudited":13,"meanGap":0.0246,"worstGap":0.0504}
{"appId":431960,"quoted":59843,"rebuilt":59843,"indexMatches":true,"hoursOnChain":14,"hoursAudited":13,"meanGap":0.0272,"worstGap":0.067}
{"appId":1091500,"quoted":0,"rebuilt":0,"indexMatches":true,"hoursOnChain":1,"hoursAudited":0,"meanGap":null,"worstGap":0}
{"appId":1938090,"quoted":0,"rebuilt":0,"indexMatches":true,"hoursOnChain":1,"hoursAudited":0,"meanGap":null,"worstGap":0}
{"appId":2868840,"quoted":61878,"rebuilt":61878,"indexMatches":true,"hoursOnChain":14,"hoursAudited":13,"meanGap":0.0368,"worstGap":0.1188}
{"appId":3240220,"quoted":0,"rebuilt":0,"indexMatches":true,"hoursOnChain":1,"hoursAudited":0,"meanGap":null,"worstGap":0}
```

All eight quoted indexes match the rebuild (the three new markets quote 0 until they have 6 hours, and so does the rebuild). On the five open markets the mean gap to SteamCharts is 2.5% to 3.7%. The worst single hour is Dota 2 at 00:00 UTC, 16.2%, while its count was falling fast; SteamCharts polls at its own minute in the hour. `--hours` prints every hour, so anyone can watch whether the gap keeps leaning one way. `npm run verify` runs the same script.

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

## Run it on devnet from the command line

The console is the easy way in. The same instructions can be sent from a terminal. Copy `.env.example` to `.env` and set `SOLANA_RPC_URL=https://api.devnet.solana.com` and `PEAK_TRADER_KEY` (any keypair with a little devnet SOL; claim test USDC for it on the console or with `POST /api/faucet`).

```bash
npm run trade -- markets                        # every market: samples, index, drift target, open interest
npm run trade -- open 730 long 100 2            # 100 test USDC, 2x long Counter-Strike 2; fills after the next hour
npm run trade -- positions                      # pending -> open once the keeper cranks the fill
npm run trade -- close 730 <id>                 # settles at the first price after this hour
npm run trade -- deposit 500                    # provide liquidity at the pool's marked-to-market value
```

What one keeper pass looks like on devnet (`/var/log/peak/keeper.jsonl`, trimmed):

```
{"event":"vote","appId":2868840,"hour":499072,"keeper":0,"source":"steam-live","players":79219,"tx":"2oMuaR2j…"}
{"event":"vote","appId":2868840,"hour":499072,"keeper":1,"source":"steam-top-chart","players":81644,"tx":"…"}
{"event":"hour-accepted","appId":2868840,"hour":499072,"sample":79219,"held":0,"samples":1}
```

## Run it locally

The console in dev mode, pointed at the live backend (or your own):

```bash
cd app && npm install
PEAK_API_ORIGIN=https://peak-beta-jade.vercel.app PEAK_FAUCET_ORIGIN=https://peak-beta-jade.vercel.app npm run dev
# Vite proxies /api to PEAK_API_ORIGIN and /api/faucet to PEAK_FAUCET_ORIGIN; open http://localhost:5173/app/
```

Your own backend (needs `.env` filled from `.env.example`):

```bash
npm install
npm run keeper                                  # three keeper keys vote, crank fills and settlements, liquidate
node --env-file=.env keeper/src/api.mjs         # read API on PEAK_API_PORT
node --env-file=.env keeper/src/faucet.mjs      # test-USDC faucet on PEAK_FAUCET_PORT
(cd app && npm run build)                       # builds the console and publishes it into web/app
PEAK_WEB_PORT=8080 PEAK_API_ORIGIN=http://127.0.0.1:<api port> PEAK_FAUCET_ORIGIN=http://127.0.0.1:<faucet port> node scripts/serve.mjs
```

`scripts/serve.mjs` serves `web/` (landing at `/`, console at `/app/`) and forwards `/api/*` the same way Vercel does in production. A full deployment from scratch: `anchor build`, deploy, then `npm run setup` (creates the test USDC mint, calls `init_config` with [`deploy/params.devnet.json`](deploy/params.devnet.json), lists games that pass the listing rule on the live chart, funds the keepers, seeds liquidity, hands the mint authority to the faucet key). The deploy commands are in [How I'd deploy it](#how-id-deploy-it).

## What PEAK is NOT

- **Not a bet on who wins a match.** It trades how many people play, not results.
- **Not a yes/no ticket.** There is no expiry; you hold a position and close it when you like.
- **Not a new idea outside games.** Perpetuals on a number nobody can buy (a price index, a rate) are an old tool. What is new here is the number: a game's live audience, with an index built so the daily cycle and idle-account farms cannot be traded.
- **Not on mainnet.** It runs on devnet with test USDC. See the [honesty table](#whats-real-vs-pending--the-honesty-table).

## The problem I set out to solve

A game's player count is the most watched number in gaming. It decides whether a launch was a hit, whether a studio's next game gets funded, and whether a streamer's audience follows. People argue about it all day. The only way to put money behind that view today is a one-off yes/no question that someone has to list, that closes on a date, and that cannot be sold at a fair price halfway.

### How many people this number belongs to

Lots of people watch this number, and people already pay to bet on public questions. Each figure has its source in [EVIDENCE.md](docs/EVIDENCE.md#market-size):

| What | Figure |
|---|---|
| Steam's record for people online at once (SteamDB, 22 March 2026) | 42,318,602 |
| Of those, in a game at that moment | 13,731,783 |
| People who played games in 2025, all platforms (Newzoo's estimate) | 3.6 billion, 936 million of them on PC |
| Games revenue in 2025 (Newzoo's estimate) | $188.8 billion |
| Volume on the two largest prediction markets, April 2026 | $24.2 billion, up from $1.8 billion a year earlier |
| Fees one of them has taken since launch | about $1.15 billion |

An illustration, not a forecast: Counter-Strike 2 alone had 984,950 people playing when it was listed on devnet. If 1 in 1,000 of the 13.7 million people in a Steam game at the March record put $20 behind a view, that would be about 13,700 traders and $275,000 of collateral. On devnet, a market's open interest is capped at 1 test USDC per player in its index, which put Counter-Strike 2's cap at 719,838 at 05:07 UTC on 8 December.

Three things make the number hard to trade honestly:

1. **It swings every day.** Counter-Strike 2's spot count moved 162.6% between its quietest and busiest hour on 7 December; PUBG's moved 800.7%. A market on the raw count pays whoever trades the clock.
2. **It can be farmed.** Free idle games whose rewards sell on the Steam market have sat in Steam's top 10 on bots: about half of one game's count, by its own developer's account, and about two-thirds of another's ([sources](docs/EVIDENCE.md#bots-on-the-chart)).
3. **Some jumps are on the calendar.** A free weekend, a deep sale or a paid game going free-to-play brings players in on a date the Steam store shows in advance. The 24-hour average only catches up over the next day, so whoever trades first takes that move from the pool.

## What I built

- **An index that cannot be traded on the clock.** The program keeps the last 24 accepted hourly samples and quotes their mean. Over the last 30 days, the worst one-hour move of that mean was 2.64% to 9.21% across the listed games.
- **A breaker for sudden jumps.** A sample more than `max_jump_bps` from the last accepted one (30% on devnet) is held. The next hour either confirms it (a real launch) or drops it (a glitch or a burst of bots). Trading is refused while a sample is held.
- **No fills at the number you can see.** Opening and closing are two steps: you place the order, and it fills at the first index posted after that hour (anyone can crank the fill). Nobody can buy just before an hourly sample they already know is coming.
- **Drift funding for a trend anyone can see.** Each market keeps a target: the 24-hour mean scaled by the last 3 hours against the same 3 hours a day earlier (capped at ±20%). While the target is above the index, longs pay shorts `(target − index) / index` spread over 24 hours; below, shorts pay longs. In `riding_a_trend_anyone_can_see_earns_about_nothing` the index rises from 101,666 to 104,166 while a long is open: a long on the plain mean would have made 2.457 USDC, and with drift funding it made −0.041 USDC, which the short received.
- **Three keepers, two must agree.** An hour counts only when a quorum of keeper keys post values within a set tolerance of their median (2 of 3 within 10% on devnet), and the median is what counts. One lying or broken keeper cannot move the index. Each keeper reads a different Steam service, and the order they vote in rotates every hour.
- **Open interest capped by the audience.** A market allows `oi_per_player` of open interest per player in the index (1 test USDC on devnet). Faking enough players to move a capped market costs more than the market can pay out.
- **A price that carries expectations.** Each fill pays the index plus a premium equal to the average long-minus-short open interest during the trade divided by `skew_scale`, capped at `max_premium_bps`. The second long into a crowded book pays more than the first; a short into it sells high. In the test, the first long fills at +4.995% and the second at +14.985%.
- **A listing rule against idle farms.** Free games need far more players than paid ones before they can list (500,000 against 50,000 in the measured run): a fake account on a paid game costs a copy. On the 7 December chart it refused all three idle games in the top 25.
- **A pool that can always pay, priced honestly.** Profit on any position is capped at its size, and the pool keeps that much free for every open position. LP shares are priced with every open position marked to market, and every listed market must be passed in, so nobody can leave ahead of a loss the pool already carries or join just after a gain.
- **Funding that pays for imbalance.** The heavier side pays the pool, per second, in proportion to how lopsided the book is.
- **Liquidation that gives the rest back.** Anyone can close a position under maintenance margin. The caller gets a fee (1% of size on devnet) and the trader gets back whatever equity is left.
- **A pause around Steam events everyone can see coming.** Each market has a guard account with one vote per keeper. Every pass, the keeper reads Steam's store (`IStoreBrowseService/GetItems`) and votes `post_event(until_hour)` on a free weekend, a discount of at least `PEAK_EVENT_DISCOUNT_PCT` (50% on devnet) or a paid game going free-to-play, until a day after the event ends (14 days for the free-to-play switch, the most the program accepts). New positions and fills are refused with `EventPause` while 2 of 3 votes are in the future. Closes, settlements, liquidations and cancels never pause. On 8 December it paused Cyberpunk 2077 (70% off) and GTA V Enhanced (50% off).
- **A check anyone can run on the keepers.** `npm run verify` needs no key: it reads every market from the chain, rebuilds each index from the stored hourly samples and compares every hour with SteamCharts.
- **A console a stranger can use.** Markets, an order ticket that shows the fill hour and liquidation price before you sign, positions with mark and profit, the pool, and every keeper vote. A faucet hands out test USDC from the page. Every write is simulated first, so a refusal shows the program's own error and costs nothing.

## Architecture

```mermaid
flowchart TB
  subgraph Browser["Browser"]
    direction LR
    C1["app/ console<br/>React 19, Wallet Standard wallets"]
  end
  subgraph Edge["Vercel (web/)"]
    direction LR
    V1["landing at /, console at /app/<br/>/api/* rewritten to the backend"]
  end
  subgraph Box["Backend box (Caddy in front)"]
    direction LR
    A1["keeper/src/api.mjs<br/>read API, 127.0.0.1:8799"]
    F1["keeper/src/faucet.mjs<br/>test USDC, 127.0.0.1:8792"]
    K1["keeper/src/run.mjs<br/>3 keeper keys: vote, crank, liquidate"]
  end
  subgraph Sources["Public data"]
    direction LR
    S1["Steam Web API<br/>per-game count, top-100 chart"]
    S2["Steam Community hub<br/>in-game count"]
    S3["SteamCharts<br/>hourly record, audit only"]
    S4["Steam store<br/>discounts, free weekends"]
  end
  subgraph Chain["programs/peak on Solana devnet"]
    direction LR
    P1["post_sample<br/>quorum, breaker, index, drift target"]
    P2["open / fill / close / settle / cancel / liquidate"]
    P4["post_event<br/>guard: pause new positions"]
    P3["deposit / withdraw<br/>LP pool"]
  end
  C1 -->|"page and /api"| V1
  V1 -->|"/api/*"| A1
  V1 -->|"/api/faucet"| F1
  C1 -->|"simulate, then wallet signs and sends"| P2
  C1 -->|"simulate, then wallet signs and sends"| P3
  S1 --> K1
  S2 --> K1
  S3 -->|"after the hour"| K1
  S4 -->|"every pass"| K1
  K1 -->|"pause vote on a store event"| P4
  K1 -->|"one signed vote per keeper per hour"| P1
  A1 -->|"reads accounts"| Chain
```

Trades never pass through the backend. The console builds each instruction, simulates it, and hands it to the user's wallet, which signs and sends it to devnet directly. The backend only reads the chain (the API), mints test USDC (the faucet) and posts the hourly votes (the keepers). Everything that moves money (the index, the breaker, positions, the pool's reserve, funding, liquidation) is decided inside the program.

| Instruction | Who | What it does |
|---|---|---|
| `init_config` | admin, once | sets the collateral mint, up to five keeper keys and the quorum, and every risk parameter |
| `list_market` | admin | opens a market for one Steam app ID |
| `init_guard` | anyone | creates a market's guard account (seeds `guard`, app id), which holds one pause vote per keeper |
| `post_event` | keeper | votes to pause new positions on one market until an hour, at most 14 days ahead; 0 withdraws; the pause holds while `quorum` votes are in the future |
| `post_sample` | keeper | votes one hour's count; once a quorum agrees, the program applies the breaker and recomputes the index and drift target |
| `deposit_liquidity` / `withdraw_liquidity` | anyone | LP tokens in and out at the pool's marked-to-market value; withdrawals only from free liquidity |
| `open_position` | trader | places an order (several per market allowed, by id), long or short, 1x up to `max_leverage_bps` (3x on devnet); locks collateral and the pool's reserve; no price yet; refused during an event pause |
| `fill_position` | anyone | fills a pending order at the first index after its hour, plus the skew premium; waits during an event pause |
| `cancel_order` | trader | withdraws an unfilled order; collateral back, open fee kept |
| `close_position` | trader | asks out of a filled position |
| `settle_position` | anyone | pays the owner at the first index after the close request, net of the premium |
| `liquidate` | anyone | closes a position under maintenance margin |

| HTTP route | Served by | What it returns |
|---|---|---|
| `GET /api/health` | read API | last keeper pass and its age, last vote, last accepted hour |
| `GET /api/config` | read API | program, collateral mint, every risk parameter |
| `GET /api/markets` | read API | every market: index, drift target, mark price, open interest, status |
| `GET /api/pool` | read API | vault, traders' collateral, reserve, pool value, LP share price |
| `GET /api/positions?owner=<key>` | read API | a wallet's positions with mark, equity and liquidation price |
| `GET /api/history?appId=<id>` | read API | accepted hourly counts with the index after each |
| `GET /api/log?limit=N` | read API | the keeper's newest log lines (votes, fills, audits) |
| `GET /api/audit?appId=<id>` | read API | accepted hourly counts against SteamCharts' own record |
| `GET /api/faucet`, `POST /api/faucet {"wallet"}` | faucet | amounts and what is left today; a claim |

More on each piece, including the faucet's limits and the hosting, in [docs/DESIGN.md](docs/DESIGN.md).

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
| No new position or fill while a keeper quorum votes a Steam event; one keeper cannot pause | `post_event`, `paused_until`, `Guard::require_open` | `one_keeper_alone_cannot_pause_a_market`, `a_quorum_pauses_new_positions_around_a_steam_event` |
| A pause never blocks an exit, and it ends on its hour or when a keeper withdraws | `close_position`, `settle_position`, `liquidate`, `cancel_order` do not read the guard | `a_pause_holds_back_fills_but_never_exits`, `a_pause_ends_on_its_hour_or_when_a_keeper_withdraws` |
| Only keepers pause, never more than two weeks ahead | `post_event` (`NotKeeper`, `BadPause`) | `only_keepers_pause_and_never_for_more_than_two_weeks` |
| Which store events call for a pause, and an ended sale never cuts its own tail short | `keeper/src/events.mjs` | `a deep discount pauses until a day after it ends`, `a keeper only raises its own vote, so an ended sale never cuts its tail short` |
| Every quoted index follows from the samples on chain | `keeper/src/verify.mjs`, `scripts/verify.mjs` | `the rebuilt index matches the quoted one when the samples are honest`, `a quoted index that does not follow from its samples is caught` |
| The daily cycle cancels out | `rollingIndex` (keeper) and the on-chain mean | `rolling index cancels a daily cycle` |
| What the console shows matches what the program will pay | `keeper/src/math.mjs`, a line-for-line port of the program's money math | `fill price matches the program on the first local fill (CS2 long, 988,534.560452)`, `the liquidation price is where equity meets maintenance` |

## What the index measures

The mean of the last 24 accepted hourly counts of players **in the game**, each the median of the keepers' votes for that hour. The three keepers read Steam's counter through three separate Steam services, each with its own host and cache:

| Keeper | Source | Endpoint |
|---|---|---|
| 0 | Steam Web API, live count for one game | `ISteamUserStats/GetNumberOfCurrentPlayers` |
| 1 | Steam's top-100 chart | `ISteamChartsService/GetGamesByConcurrentPlayers` |
| 2 | Steam Community app hub, its "N In-Game" figure | `steamcommunity.com/app/<id>` |

A keeper only votes a reading taken inside the hour it votes for. The program closes an hour as soon as two votes agree within 10%, so the keeper rotates who votes first every hour: each source is in the deciding pair two hours in three, and the third stands down once the hour is closed. After each hour closes, the keeper writes an `audit` line comparing the accepted count with SteamCharts' own point for that hour. SteamCharts polls Steam separately and publishes about an hour late, which is why it audits instead of voting. Anyone can repeat that comparison from the Keepers page or `GET /api/audit`.

## Engineering decisions & the traps that taught me something

- **The live count is the wrong number to trade.** I started with the spot count, then measured a day of it: 100-800% swings between night and evening. A 24-hour mean kills that, and the test `rolling index cancels a daily cycle` proves it on a 50% sine-wave day.
- **Bots made me split the listing rule by price.** The top-100 chart had three idle games in the top 25. A paid/free split refused all three without a hand-kept blocklist, and it also refused some real free games. I took that cost.
- **The breaker had to let launches through.** A plain "refuse big jumps" rule would freeze the market on exactly the day people want to trade it. Holding the jump for one hour and accepting it if the next hour agrees separates a launch from a glitch.
- **A public number needs a price, not just an index.** My first version filled every trade at the index. Asked "isn't it just reading the number?", I checked and it was worse: the 24-hour mean lags, so its next hour is partly computable, and a known Steam sale would be free money for anyone who longed first. Fills now wait for the next hour and a skew premium makes the crowded side pay. That was still not enough: replaying a month of real data showed a chart reader making +4.58% per trade. I first tried trading a projected price instead of the mean; it over-shot the other way (−5.9% at a day's hold, because short trends fade). What worked is the textbook perpetual answer: keep settling on the mean and charge the predictable drift as funding. Worst cell 458 → 73 bps, and I fitted the two settings on the first half of the month before checking them on the second.
- **Profit is capped so the pool never runs dry.** A game can 10x its audience. Without a cap, one lucky long could drain the pool. With it, every open position has its maximum payout set aside.
- **The program crashed before a single test failed.** Adding the drift fields pushed several instructions over Solana's 4 KB stack frame; the symptoms were a divide-by-zero in code that could not divide by zero and an access violation on cancel. Boxing the large accounts fixed every one.
- **Funding was off by a factor I wrote down wrong, not the program.** My first test expected 129.85 back; the program paid 129.62. The difference was three hours of funding I had forgotten. The test now states the funding line explicitly.
- **The chain's clock is the only clock.** A local validator ran 303 seconds, later 14 minutes, behind wall time and refused every vote as `HourInFuture`. The keeper now votes for the hour the chain is in (`getBlockTime`), never the server's.
- **The third source was voting too late to count.** Keeper 2 first voted SteamCharts' hourly point, which is usually about 70 minutes old, so it almost never had a reading inside the hour and two Steam services carried every vote. It now reads the Steam Community hub's in-game count, and SteamCharts moved to the audit it is good at. The community site answered 429 from the server, so the keeper asks it only when keeper 2 can still vote, and retries once.
- **The hour closes on the second vote, so order matters.** Whoever votes first decides which two sources carry the hour. The vote order rotates hourly, and the remaining keeper stands down once the chain shows the hour closed. By 02:39 UTC on 8 December the devnet log held 55 accepted hours and exactly 110 votes.
- **The faucet saw Vercel, not the user.** Behind Vercel, every claim arrived from Vercel's egress addresses, so everyone would have shared the same three claims a day per egress address. Caddy now passes `X-Vercel-Forwarded-For` (which Vercel sets and overwrites) as the client address, and the faucet reads the last `X-Forwarded-For` entry, the one the proxy appended.
- **A sale is a jump you can see coming.** The skew premium makes a crowd pay more, but on a 70%-off weekend the whole crowd is right and the pool still pays the first in. So the keepers read the store and vote a pause, and the program counts the quorum-th largest vote so one keeper cannot pause a market alone. The tempting rule is to withdraw the vote when the sale disappears from the store, but that would end the pause while the sale's hours are still inside the 24-hour average. So a keeper only ever raises its own vote, and the old one runs out on its hour.
- **A restart repeated the audit.** The keeper kept its audited hours in memory, so every restart wrote the last hour's audit line again. It now seeds them from the log, and the log rotates daily with 14 days kept, which the API reads back.

## What's real vs pending — the honesty table

| Item | Status | Proof |
|---|---|---|
| Program logic: keeper quorum, index, breaker, next-hour fills, drift funding, skew premium, open-interest cap, pool, positions, funding, liquidation, event pause | Real, tested in a local Solana VM | `programs/peak/tests/rules.rs`, 32 passing |
| Devnet deployment, eight markets (five open, three warming up) | Real, live; program upgraded 8 Dec 04:58 UTC for the event pause | [`deploy/devnet.json`](deploy/devnet.json), program [`4yVXJzrZ…ywv4F`](https://explorer.solana.com/address/4yVXJzrZXAGSrY5ix15JLMP1H6vC5BYuCJv6f95ywv4F?cluster=devnet), `GET /api/markets` |
| Keepers voting every hour from three Steam services, SteamCharts audit | Real, live since 7 Dec 2026 16:30 UTC | votes on chain from the three keeper keys; Keepers page; `keeper/test/sources.test.mjs`, `keeper/test/live.test.mjs` |
| Trading console: markets, order ticket, positions, pool, keepers, faucet button | Real, live | [peak-beta-jade.vercel.app/app/](https://peak-beta-jade.vercel.app/app/); deposit, withdraw, three orders and a cancel sent from it ([EVIDENCE.md](docs/EVIDENCE.md#trades-through-the-console-on-devnet-7-8-dec-2026)) |
| A fill and a settlement on devnet | Real, through the live site on 8 Dec | CS2 2x long filled at 763,952.43, settled at the 04:00 index and paid 93.21 back on 99.90; Slay the Spire 2 3x short filled at 59,426.44 and paid 46.93 back on 49.95. Every transaction in [EVIDENCE](docs/EVIDENCE.md) |
| Event pause on Steam store events | Real, live on devnet | Cyberpunk 2077 and GTA V Enhanced paused by all three keepers on 8 Dec; six `PostEvent` transactions in [EVIDENCE](docs/EVIDENCE.md#event-pause-on-devnet-8-dec-2026); `keeper/test/events.test.mjs` |
| Traders who are not me | Real, two fills | wallet `EygDkCJC…TpM` had Counter-Strike 2 orders filled at 03:03 and 05:05 UTC on 8 Dec ([EVIDENCE](docs/EVIDENCE.md#event-pause-on-devnet-8-dec-2026)) |
| Keeper output checkable without trusting me | Real | `npm run verify` rebuilt all 8 indexes from the chain and matched them at 05:08 UTC on 8 Dec; `keeper/test/verify.test.mjs` |
| Liquidation bot | Real, fired on devnet: a 3x Dota 2 long liquidated by keeper 0 at 11:03 UTC on 8 Dec after a larger short flipped the skew; liquidator +179.82, trader +972.89 back on 5,994. Both wallets were ours | [`FH5zLpQL…vRLCvMyn`](https://explorer.solana.com/tx/FH5zLpQLbvRc1ypSKXXnjmq15Lh4zPScJrihXoFxaPjY8takiyraHfntPicSVDKUc6ACAK3Vsm5qStkvRLCvMyn?cluster=devnet), [EVIDENCE](docs/EVIDENCE.md#liquidation-on-devnet-8-dec-2026) |
| Read API and faucet | Real, live | `keeper/test/api.test.mjs`, `keeper/test/faucet.test.mjs`; `GET /api/health`, `GET /api/faucet` |
| Console numbers match the program | Real, tested | `keeper/test/math.test.mjs` checks the port against the first local fill and the rule tests |
| Wallet flow driven end to end in a real browser | Real | `app/e2e/wallet-flow.mjs`: headless Chrome with an injected Wallet Standard wallet whose signatures are made in Node; it sent the devnet transactions in EVIDENCE |
| Chart readers no longer beat the market (worst 458 → 73 bps) | Real, replayed on a month of Steam history for 15 games | `experiments/drift.mjs` |
| Measured swings, index moves, listing results | Real, from 7 Dec 2026 data | `experiments/measure.mjs`, [EVIDENCE.md](docs/EVIDENCE.md) |
| Independent keeper operators (quorum code is built; all three keys are run by me; `npm run verify` lets anyone check their output meanwhile) | **Pending** | [DESIGN.md](docs/DESIGN.md#7-who-controls-what) |
| Landing page fonts | Replaced: Inter and Geist Mono, both SIL OFL, licences shipped next to the files | [`web/fonts/`](web/fonts) |
| Landing page build | Reused from a third-party site's build (scripts, styles, photos and videos); copy, logo, art and fonts are PEAK's own | `web/_next/` |
| Audit | None | [docs/SECURITY.md](docs/SECURITY.md) is an internal review |

## Attack → test

| The abuse | The answer |
|---|---|
| A stranger posts a fake count | `a_keeper_cannot_vote_twice_or_be_a_stranger` |
| One keeper lies | `a_lying_keeper_is_outvoted_by_the_median` |
| The keeper back-dates or pre-dates a sample | `a_sample_for_the_same_hour_or_a_future_hour_is_refused` |
| A keeper votes a reading from another hour | `each keeper votes its own source, only for readings taken in that hour` |
| A bot farm spikes a game for an hour | `a_one_hour_spike_is_held_and_blocks_trading_until_the_next_hour_settles_it` |
| Trading the evening peak | `rolling index cancels a daily cycle` |
| Buying just before an hourly sample you can already predict | `an_order_fills_at_the_next_hours_price_not_the_one_the_trader_saw` |
| Riding a rise the chart already shows | `riding_a_trend_anyone_can_see_earns_about_nothing` |
| Faking players to move a big position | `open_interest_is_capped_by_the_player_count` |
| Everyone piling in before a known sale or patch | `joining_the_crowded_side_costs_more_than_joining_first` |
| Trading a known free weekend or sale | `one_keeper_alone_cannot_pause_a_market`, `a_quorum_pauses_new_positions_around_a_steam_event`, `a_pause_holds_back_fills_but_never_exits`, `a_pause_ends_on_its_hour_or_when_a_keeper_withdraws`, `only_keepers_pause_and_never_for_more_than_two_weeks`; live on devnet: Cyberpunk 2077 (70% off) and GTA V Enhanced (50% off) paused on 8 Dec ([EVIDENCE](docs/EVIDENCE.md#event-pause-on-devnet-8-dec-2026)) |
| A rogue keeper pausing a market on its own | `one_keeper_alone_cannot_pause_a_market` |
| A keeper quietly shading the index | `npm run verify` rebuilds every index from the chain and compares each hour with SteamCharts; `a quoted index that does not follow from its samples is caught` |
| Opening a position the pool could not pay | `a_position_the_pool_cannot_cover_is_refused` |
| An LP running before a big win is paid | `liquidity_backing_open_positions_cannot_be_withdrawn`, `an_lp_cannot_leave_ahead_of_a_loss_the_pool_already_carries` |
| Liquidating someone who is still healthy | `a_healthy_position_cannot_be_liquidated` |
| Trading on a feed that has stopped | `trading_stops_when_the_index_goes_stale` |
| Draining the faucet with many wallets from one address | `one address cannot claim for many wallets`, `a wallet claims once a day` |
| Draining the faucet's SOL | `SOL stops at the daily cap; test USDC still flows` |
| Rotating through an IPv6 prefix | `IPv6 addresses count per /64, so one connection cannot rotate through its prefix` |
| Forging `X-Forwarded-For` to look like a new address | `behind the proxy the address is the entry the proxy appended, not one the client wrote` |
| Flooding the faucet with claims | `claims run one at a time and a full queue answers 503 instead of growing` |
| Reading files outside `web/` through `scripts/serve.mjs` (`../`, `web-private/`) | `path traversal out of the root is 403`, `a sibling directory sharing the root prefix is not served` |
| Crashing the static server with a bad `%` escape | `a malformed escape is a 400, and the server keeps serving` |
| Hammering `/api/positions` to get the keeper's RPC rate-limited | `HTTP: positions are read from the chain once per cache window, whichever owner asks` |

## The app

The console in `app/` is Vite, React 19 and Tailwind v4, built on shadcn primitives over base-ui (started from an MIT dashboard template; its licence is kept at `app/src/components/ui/LICENSE`). It is served at `/app/` and uses hash routes.

| Page | What it does |
|---|---|
| Markets | every market's last hour, 24-hour index, trend against yesterday, open interest and status |
| Market (`#/market/<appId>`) | hourly counts with the index line, open interest, the keeper record for that game, and the order ticket: side, collateral, leverage, fee, size, fill hour, liquidation price, most it can win |
| Positions | your orders and positions: entry, mark, profit, worth, liquidation price (from the read API, computed with `keeper/src/math.mjs`); Cancel a pending order, Close an open one |
| Pool | pool value, share price, where the money is (vault, traders' collateral, reserve, free); Deposit and Withdraw at the marked-to-market share price |
| Keepers | the three keepers, the quorum, every vote hour by hour with its transaction, and SteamCharts' number for the same hour |

Wallets connect through Wallet Standard (Phantom, Solflare, Backpack and any other wallet that announces itself). Every write is built in `app/src/lib/chain.ts`, simulated against devnet, and only then handed to the wallet; a refusal shows the program's error name and code (`app/src/lib/refusal.ts`). The **Get test USDC** button calls the faucet. After the build the interface had two design reviews: an unslop pass (see [Credits](#credits)) and then a checklist pass that ended with 0 lint failures.

## Limitations

- **The keepers are all mine.** The quorum code is built and tested, but three keys on one server run by one person are one point of trust. Every vote is public, and `npm run verify` lets anyone rebuild every index from the chain and compare each hour with SteamCharts without a key. That catches a wrong index or a steady lean; it does not stop two keys from posting one.
- **A publisher knows its own dates first.** A studio knows its sale, free weekend or update date before the store shows it. The event pause cannot see that; the open-interest cap is the only bound.
- **The event pause has one source.** All three keepers read the same Steam store endpoint for events, so the event quorum is three keys on one source. A store outage or a wrong discount flag reaches all three. A pause stops new positions only, never exits, and lasts at most 14 days per vote.
- **All three sources are Steam.** They are separate Steam services with separate caches, but nothing outside Steam measures this number, so a Steam-side error reaches all three. The quorum catches one broken endpoint, not Steam being wrong.
- **The devnet index opens after 6 hours, not 24.** So the markets could trade the same day, devnet uses `min_samples` 6 (`deploy/params.devnet.json`); mainnet would use 24 (`deploy/params.mainnet.example.json`). Until 24 hours exist, the index is the mean of fewer hours and still carries part of the daily cycle. The drift target needs 27 hours of history; until then it equals the index.
- **The liquidation bot has not fired on devnet yet.** It runs every pass, but no devnet position has fallen under maintenance so far.
- **Some predictability is left.** After drift funding, the best chart-reading strategy on a month of data makes up to 0.33% before fees (under the 0.2% round-trip fee plus premium), and a contrarian who holds a full day against yesterday's trend makes up to 0.73%. The funding settings were fitted on one month of 15 games.
- **A patient bot farm on a big free game** could still move the index over a full day. The listing threshold and the open-interest cap make that cost more than it can win on the measured numbers, but it can still be done.
- **Skew funding owed to the pool is not counted in the LP share price**, which undervalues the pool slightly. That favours existing LPs over new ones, never the other way.
- **The landing page reuses a third-party site's build**: its scripts, styles, photos and videos. The fonts are now Inter and Geist Mono (SIL OFL, in `web/fonts/`), and the copy, logo and art are PEAK's own, but the landing would still need its own build before any public launch.
- **No audit.**

## Security

[docs/SECURITY.md](docs/SECURITY.md) is an internal review of the devnet deployment: who holds which key (the admin key is the program's upgrade authority, so it is the largest trust assumption), what a stolen keeper key can and cannot do, every faucet and API abuse path with what bounds it, the box, and the changes required before mainnet. The faucet runs on its own key that holds only the test mint's authority; setup hands that authority over, so the admin key never sits on the server.

## Tech stack

Solana · Anchor 1.2.2 · SPL Token · LiteSVM 0.15 for program tests · Node 20+ (`node --test`; CI runs Node 22) · `@anchor-lang/core` and `@solana/web3.js` · Vite, React 19, Tailwind v4, shadcn on base-ui, recharts, lucide, zustand · `@solana/wallet-adapter` with Wallet Standard · Steam Web API · Steam Community · SteamCharts · Vercel · Caddy · pm2.

## Project layout

```
programs/peak/src/lib.rs        the on-chain program
programs/peak/tests/rules.rs    32 rule tests against the compiled program
keeper/src/run.mjs              the keeper: three keys vote in rotated order, crank fills and settlements, liquidate
keeper/src/sources.mjs          which source each keeper votes, the vote order, the SteamCharts audit
keeper/src/steam.mjs            Steam Web API, Steam Community and SteamCharts readers
keeper/src/index.mjs            index, cross-check, breaker, listing rule
keeper/src/events.mjs           which Steam store events call for a pause, and until when
keeper/src/verify.mjs           rebuilds an index from the chain's samples and audits each hour against SteamCharts
keeper/src/math.mjs             the program's money math, ported line for line (fills, value, liquidation price, pool value)
keeper/src/chain.mjs            PDAs, reads and instructions for the program
keeper/src/api.mjs              read API: health, config, markets, pool, positions, history, log, audit
keeper/src/faucet.mjs           test-USDC faucet with its own mint key and per-wallet, per-address and daily limits
keeper/src/logfile.mjs          reads the keeper log and its rotated copies
keeper/idl/peak.json            the program's interface
keeper/test/                    90 tests: api 21, events 9, faucet 12, index 7, live 10, logfile 3, math 6, serve 9, sources 7, verify 6
app/src/pages/                  console pages: markets, market, positions, pool, keepers
app/src/lib/chain.ts            every write the console makes: build, simulate, sign, confirm
app/src/lib/api.ts              read API client
app/src/components/ui/          shadcn primitives (MIT, LICENSE kept beside them)
app/test/                       11 console tests: format 6, refusal 5
app/e2e/wallet-flow.mjs         drives the console in headless Chrome with an injected Wallet Standard wallet
experiments/measure.mjs         measures swings, index moves and listings on today's chart
experiments/drift.mjs           replays real history to check whether chart readers beat the market
scripts/setup.mjs               idempotent cluster setup: mint, config, markets, keepers, faucet, seed liquidity
scripts/trade.mjs               trade from the command line
scripts/verify.mjs              keyless check: every index rebuilt from the chain, every hour against SteamCharts (npm run verify)
scripts/serve.mjs               serves web/ and forwards /api to the API and faucet (local and non-Vercel hosts)
web/                            the public site: landing at /, built console at /app/
web/vercel.json                 Vercel config: /api rewrite, /app redirect, cache headers
deploy/keeper-vps.sh            ships keeper, API and faucet to a Linux box under pm2, daily log rotation
deploy/site-vps.sh              syncs web/ and installs the Caddy site block
deploy/Caddyfile.peak           Caddy block: faucet and API on 127.0.0.1, client address from Vercel
deploy/params.devnet.json       the risk parameters live on devnet
deploy/params.mainnet.example.json  the same with a full 24-hour warm-up
deploy/devnet.json              every devnet address and setup transaction
deploy/README.md                how the site and backend are deployed
.github/workflows/tests.yml     CI: keeper, program and console jobs
docs/DESIGN.md                  rules, roles, services, threats
docs/SECURITY.md                keys, powers, abuse paths, before-mainnet list
docs/EVIDENCE.md                every figure with its source, devnet transactions
docs/PITCH.md                   the full pitch
docs/BUILD.md                   what shipped and what each step was accepted on
docs/SUBMISSION.md              submission form answers, drawn from this README and EVIDENCE
docs/screens/                   console captures
```

## How I'd deploy it

The steps, in order ([deploy/README.md](deploy/README.md) has the detail):

```bash
anchor build
solana program deploy target/deploy/peak.so --program-id target/deploy/peak-keypair.json -u devnet
npm run setup                                    # PEAK_CLUSTER=devnet in .env: mint, init_config, list markets, fund keepers and faucet, seed liquidity
PEAK_HOST=root@<host> PEAK_RPC=<rpc url> PEAK_API_PORT=8799 PEAK_FAUCET_PORT=8792 deploy/keeper-vps.sh
PEAK_HOST=root@<host> PEAK_SITE_HOST=<hostname> deploy/site-vps.sh
(cd app && npm run build) && cd web && npx vercel deploy --prod --yes
```

The keeper, API and faucet run under pm2; the API and faucet listen on 127.0.0.1 and only Caddy is public. Vercel serves `web/` and rewrites `/api/*` to the box. Pushing to GitHub does not deploy; the last command does. For mainnet, [docs/SECURITY.md](docs/SECURITY.md#before-mainnet) lists what changes first: the upgrade authority, independent keepers, real USDC and no faucet.

## Tests

| Suite | Runner | Tests |
|---|---|---|
| Program rules | `cargo test -p peak --test rules` | 32 |
| Read API | `node --test keeper/test/api.test.mjs` | 21 |
| Event pause rule | `node --test keeper/test/events.test.mjs` | 9 |
| Faucet | `node --test keeper/test/faucet.test.mjs` | 12 |
| Index, cross-check, breaker, listing | `node --test keeper/test/index.test.mjs` | 7 |
| Live Steam services | `node --test keeper/test/live.test.mjs` | 10 |
| Keeper log reader | `node --test keeper/test/logfile.test.mjs` | 3 |
| Money math port | `node --test keeper/test/math.test.mjs` | 6 |
| Static server | `node --test keeper/test/serve.test.mjs` | 9 |
| Keeper sources and audit | `node --test keeper/test/sources.test.mjs` | 7 |
| Keyless verify | `node --test keeper/test/verify.test.mjs` | 6 |
| Console formats | `cd app && node --test test/format.test.mjs` | 6 |
| Console refusal messages | `cd app && node --test test/refusal.test.mjs` | 5 |
| **Total** | | **133** |

`npm test` runs the 90 keeper-side tests, `cd app && npm test` the 11 console tests. The read API suite counts its eight HTTP route checks as subtests. CI runs all three groups on every push ([run 47915569444](https://github.com/subheeksh5599/peak/actions/runs/47915569444), all three jobs green), with the live Steam tests in their own step so a Steam outage does not hide the rest.

## Credits

- [shadcn-dashboard-landing-template](https://github.com/shadcnstore/shadcn-dashboard-landing-template) by ShadcnStore, MIT: the console's UI primitives started from it; its licence is at `app/src/components/ui/LICENSE`.
- [Base UI](https://base-ui.com), [Recharts](https://recharts.org), [Lucide](https://lucide.dev), [Tailwind CSS](https://tailwindcss.com), [Vite](https://vite.dev), [React](https://react.dev).
- [`@solana/wallet-adapter`](https://github.com/anza-xyz/wallet-adapter) for Wallet Standard wallets, [`@anchor-lang/core`](https://www.anchor-lang.com) and `@solana/web3.js` for the program client, LiteSVM for the program tests.
- The [Steam Web API](https://steamcommunity.com/dev) and Steam Community for the player counts, and [SteamCharts](https://steamcharts.com) for the hourly record used to measure and audit.
- unslop by Damir Sokolovsky (CC BY 4.0), used as a design pass over the console.

## License

MIT, see [LICENSE](LICENSE). The UI primitives in `app/src/components/ui/` carry their own MIT licence from ShadcnStore. The landing page in `web/` (outside `web/app/`) reuses a third-party site's build whose licence is not cleared; see [Limitations](#limitations). Its fonts, Inter and Geist Mono, are under the SIL Open Font License (`web/fonts/`).
