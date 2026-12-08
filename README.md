<div align="center">

# PEAK

**Perpetual futures on Steam player counts, on Solana.**

Go long or short on how many people are playing a game. Hold the position as long as you like, with up to 3x leverage.

[![CI](https://github.com/subheeksh5599/peak/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/subheeksh5599/peak/actions/workflows/tests.yml)
[![Tests](https://img.shields.io/badge/tests-133%20passing-2ecc71)](#testing)
[![Network](https://img.shields.io/badge/network-Solana%20devnet-9945FF)](https://explorer.solana.com/address/4yVXJzrZXAGSrY5ix15JLMP1H6vC5BYuCJv6f95ywv4F?cluster=devnet)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow)](LICENSE)

[**Open the app**](https://peak-beta-jade.vercel.app/app/) · [Design](docs/DESIGN.md) · [Security](docs/SECURITY.md) · [Evidence](docs/EVIDENCE.md) · [Program on explorer](https://explorer.solana.com/address/4yVXJzrZXAGSrY5ix15JLMP1H6vC5BYuCJv6f95ywv4F?cluster=devnet)

</div>

---

Every game on Steam has a public number: how many people are playing it right now. PEAK turns that number into a market. One perpetual market per game, open around the clock. A long earns when the game's 24-hour player average rises, a short when it falls, and a liquidity pool takes the other side.

The count is public, so the market is built to stop anyone trading what they can already see. Orders fill at the next hourly index, never the number on screen. A trend visible on the chart is charged as funding. The crowded side pays a premium. Every rule that touches money is enforced inside the Solana program.

> **Status:** live on Solana devnet with test USDC. Eight markets are listed: six are open and two are paused for a Steam sale. Three keepers have posted Steam player counts every hour since 7 December 2026. Fills, settlements and the first liquidation have all run on chain.

![PEAK markets](docs/screens/markets.png)

## Contents

- [Features](#features)
- [How it works](#how-it-works)
- [Architecture](#architecture)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Deployment](#deployment)
- [Testing](#testing)
- [Security](#security)
- [Known limitations](#known-limitations)
- [Project structure](#project-structure)
- [Documentation](#documentation)
- [License](#license)

## Features

- **A 24-hour index.** The program keeps the last 24 accepted hourly counts and quotes their mean. That cancels the daily cycle: spot counts swing 100–800% inside a day, but the index's worst one-hour move over 30 days was 2.6–9.2%.
- **Three keepers, one median.** Each keeper reads a different Steam service. An hour is accepted when two of three agree within 10%, and the median counts, so one faulty or dishonest keeper cannot move the index.
- **Next-hour fills.** Opens and closes fill at the first index posted after the order. Nobody can trade an hourly sample they already know.
- **Crowd-aware pricing.** Each fill pays a premium set by the long-minus-short imbalance, capped at 20%. Drift funding charges for a trend anyone can see on the chart.
- **A pool that can always pay.** Each position's maximum payout is reserved when it opens. LP shares are priced against every open position, marked to market.
- **Permissionless keepers.** Anyone can crank fills and settlements, and anyone can liquidate a position below its maintenance margin.
- **Event pauses.** Keepers read the Steam store and vote to pause new positions around free weekends, deep discounts and free-to-play switches. Exits never pause.
- **Keyless verification.** `npm run verify` rebuilds every index from on-chain samples and audits each hour against SteamCharts, with no key required.

## How it works

### The index

Each hour, three keepers read the player count from three separate Steam services:

| Keeper | Source | Endpoint |
|---|---|---|
| 0 | Steam Web API, live count per game | `ISteamUserStats/GetNumberOfCurrentPlayers` |
| 1 | Steam top-100 chart | `ISteamChartsService/GetGamesByConcurrentPlayers` |
| 2 | Steam Community app hub, "In-Game" count | `steamcommunity.com/app/<id>` |

Each keeper posts its reading with `post_sample`. Once a quorum agrees, the program:

1. Runs the jump breaker. A sample more than 30% from the last accepted one is held until the next hour confirms or rejects it, and trading is paused meanwhile.
2. Stores the sample in the market's 48-slot ring.
3. Recomputes the index (mean of the last 24 samples) and the drift target.

The vote order rotates each hour, so every source is in the deciding pair two hours in three. After each hour closes, the keeper logs an audit line against SteamCharts' independent record.

### A trade

```
open_position ──► keepers post the next hour ──► fill_position ──► open
                                                                    │
settle_position ◄── keepers post the next hour ◄── close_position ◄─┘
```

- **Open.** The trader posts collateral (1x–3x). The order is pending, and the pool reserves its maximum payout.
- **Fill.** After the next hour is posted, anyone calls `fill_position`. The entry is that index plus the skew premium.
- **Close.** The trader calls `close_position`, and `settle_position` pays out at the following hour's index.
- **Cancel.** A pending order can be cancelled. The collateral comes back and the open fee is kept.
- **Liquidate.** Any time equity falls below maintenance margin (10% of size on devnet), anyone may call `liquidate`. The caller earns 1% of size and the trader receives the remainder.

### Pricing and funding

| Mechanism | Rule |
|---|---|
| Mark price | index × (1 + skew / `skew_scale`), with skew = long OI − short OI and the premium capped at `max_premium_bps` |
| Fill price | uses the average skew before and after the trade, so joining the crowded side costs more |
| Skew funding | the heavier side pays the pool, up to `funding_bps_per_day` when the book is one-sided |
| Drift funding | while today's hours run above the same hours yesterday, longs pay shorts the gap spread over `drift_hours` (and the reverse) |
| Profit cap | a position's profit never exceeds its reserve (its size) |
| Open-interest cap | `oi_per_player` of open interest per player in the index |

On a month of real hourly data for 15 games, drift funding cut the best chart-reading strategy from 458 to 73 basis points per trade (`experiments/drift.mjs`).

### Liquidity pool

LPs deposit collateral and receive LP tokens at the pool's marked-to-market value. The pool earns open fees, funding, and the losses of losing traders. It pays winners up to their reserve. Only liquidity not reserved for open positions can be withdrawn.

### Event pauses

Each market has a guard account holding one vote per keeper. On a free weekend, a discount of 50% or more, or a paid game going free-to-play, keepers vote `post_event(until_hour)`. The pause runs until a day after the event ends, at most 14 days ahead. While a quorum of votes is in the future, new positions and fills are refused with `EventPause`. Closes, settlements, liquidations and cancellations are never paused.

## Architecture

```mermaid
flowchart TB
  subgraph Browser["Browser"]
    direction LR
    C1["app/ console<br/>React 19, Wallet Standard"]
  end
  subgraph Edge["Vercel (web/)"]
    direction LR
    V1["static site and console<br/>/api/* rewritten to the backend"]
  end
  subgraph Box["Backend (Caddy in front)"]
    direction LR
    A1["keeper/src/api.mjs<br/>read API"]
    F1["keeper/src/faucet.mjs<br/>test-USDC faucet"]
    K1["keeper/src/run.mjs<br/>vote, crank, liquidate"]
  end
  subgraph Sources["Public data"]
    direction LR
    S1["Steam Web API"]
    S2["Steam Community"]
    S3["SteamCharts (audit)"]
    S4["Steam store (events)"]
  end
  subgraph Chain["programs/peak on Solana"]
    direction LR
    P1["post_sample"]
    P2["positions"]
    P3["LP pool"]
    P4["post_event"]
  end
  C1 --> V1
  V1 -->|"/api/*"| A1
  V1 -->|"/api/faucet"| F1
  C1 -->|"simulate, sign, send"| P2
  C1 -->|"simulate, sign, send"| P3
  S1 --> K1
  S2 --> K1
  S3 --> K1
  S4 --> K1
  K1 --> P1
  K1 --> P4
  A1 -->|"reads accounts"| Chain
```

Trades never pass through the backend. The console builds each instruction, simulates it against the cluster, and hands it to the user's wallet to sign and send. The backend has three jobs: it reads chain state (API), mints test USDC (faucet), and posts hourly votes and cranks (keepers).

### On-chain accounts

| Account | Seeds | Holds |
|---|---|---|
| `Config` | `["config"]` | admin, keeper set and quorum, risk parameters, pool totals |
| Vault | `["vault"]` | collateral and pool liquidity |
| LP mint | `["lp"]` | pool shares |
| `Market` | `["market", app_id]` | sample ring, index, drift target, open interest, funding accumulators |
| `Guard` | `["guard", app_id]` | one event-pause vote per keeper |
| `Position` | `["position", market, owner, id]` | side, collateral, size, entry, reserve, status |

### Instructions

| Instruction | Caller | Effect |
|---|---|---|
| `init_config` | admin, once | collateral mint, keepers and quorum, risk parameters |
| `list_market` | admin | opens a market for one Steam app ID |
| `init_guard` | anyone | creates a market's guard account |
| `post_sample` | keeper | votes one hour's count; on quorum, applies the breaker and updates the index |
| `post_event` | keeper | votes an event pause until an hour (0 withdraws) |
| `deposit_liquidity` / `withdraw_liquidity` | anyone | LP in and out at the marked-to-market value |
| `open_position` | trader | places an order and reserves its maximum payout |
| `fill_position` | anyone | fills a pending order at the next hour's index plus premium |
| `cancel_order` | trader | cancels an unfilled order |
| `close_position` | trader | requests an exit |
| `settle_position` | anyone | pays out at the next hour's index |
| `liquidate` | anyone | closes a position under maintenance margin |

### HTTP API

| Route | Returns |
|---|---|
| `GET /api/health` | last keeper pass and its age, last vote, last accepted hour |
| `GET /api/config` | program, collateral mint, risk parameters |
| `GET /api/markets` | every market: index, drift target, mark, open interest, status |
| `GET /api/pool` | vault, traders' collateral, reserve, pool value, share price |
| `GET /api/positions?owner=<key>` | a wallet's positions with mark, equity and liquidation price |
| `GET /api/history?appId=<id>` | accepted hourly counts with the index after each |
| `GET /api/audit?appId=<id>` | accepted counts against SteamCharts |
| `GET /api/log?limit=N` | recent keeper events |
| `GET`/`POST /api/faucet` | faucet limits; claim test USDC for a wallet |

## Getting started

### Use the hosted app

You need a Solana wallet (Phantom, Solflare or Backpack) set to **devnet**.

1. Open [peak-beta-jade.vercel.app/app](https://peak-beta-jade.vercel.app/app/) and click **Connect wallet**.
2. Click **Get test USDC**. You get 1,000 test USDC, plus 0.02 SOL for fees if your wallet needs it.
3. Pick a market, choose **Long** or **Short**, then set collateral and leverage. The ticket shows the fill hour, the liquidation price and the maximum payout before you sign.
4. Track the order under **Positions**. It fills a few minutes after the next hour starts.

### Prerequisites for development

- Node.js 20 or later
- Rust, the Solana CLI and Anchor 1.2 (only to build or test the program)

### Run the console locally

```bash
cd app
npm install
PEAK_API_ORIGIN=https://peak-beta-jade.vercel.app \
PEAK_FAUCET_ORIGIN=https://peak-beta-jade.vercel.app \
npm run dev
# http://localhost:5173/app/
```

### Run the backend

```bash
npm install
cp .env.example .env                              # fill in RPC, keys and ports

npm run keeper                                    # keepers: vote, crank, liquidate
node --env-file=.env keeper/src/api.mjs           # read API
node --env-file=.env keeper/src/faucet.mjs        # test-USDC faucet

(cd app && npm run build)                         # builds the console into web/app
PEAK_WEB_PORT=8080 \
PEAK_API_ORIGIN=http://127.0.0.1:<api-port> \
PEAK_FAUCET_ORIGIN=http://127.0.0.1:<faucet-port> \
node scripts/serve.mjs                            # serves web/ and proxies /api
```

### Command-line trading

```bash
npm run trade -- markets                  # every market and its index
npm run trade -- open 730 long 100 2      # 100 test USDC, 2x long Counter-Strike 2
npm run trade -- positions                # pending → open after the next hour
npm run trade -- close 730 <id>           # settles at the next hour's index
npm run trade -- deposit 500              # provide liquidity
```

### Verify the keepers

```bash
SOLANA_RPC_URL=https://api.devnet.solana.com npm run verify
```

This reads every market from the chain and rebuilds each index from the stored samples. It then compares every hour with SteamCharts and exits non-zero if a quoted index does not follow from its samples.

## Configuration

Runtime settings live in `.env` (see [`.env.example`](.env.example)). The main groups:

| Group | Variables |
|---|---|
| Cluster | `SOLANA_RPC_URL`, `PEAK_CLUSTER` |
| Keys | `PEAK_ADMIN_KEY`, `PEAK_KEEPER_KEYS`, `PEAK_FAUCET_KEY`, `PEAK_TRADER_KEY` |
| Listing rule | `PEAK_MIN_PLAYERS`, `PEAK_MIN_PLAYERS_FREE` |
| Keeper | `PEAK_TICK_SECS`, `PEAK_LOG_FILE`, `PEAK_EVENT_DISCOUNT_PCT`, `PEAK_MAX_SOURCE_GAP` |
| Services | `PEAK_API_PORT`, `PEAK_FAUCET_PORT`, `PEAK_BIND_HOST`, `PEAK_TRUST_PROXY` |
| Faucet limits | `PEAK_FAUCET_USDC`, `PEAK_FAUCET_SOL`, `PEAK_FAUCET_DAILY_SOL`, `PEAK_FAUCET_PER_IP_PER_DAY` |

On-chain risk parameters are set once at `init_config` from [`deploy/params.devnet.json`](deploy/params.devnet.json):

| Parameter | Devnet |
|---|---|
| Quorum / vote tolerance | 2 of 3 / 10% |
| Max leverage | 3x |
| Maintenance margin | 10% of size |
| Open fee / liquidation fee | 0.1% / 1% |
| Breaker | 30% jump |
| Max premium | 20% |
| Skew funding | up to 1% per day |
| Minimum samples | 6 (24 for mainnet, [`params.mainnet.example.json`](deploy/params.mainnet.example.json)) |
| Max index staleness | 2 hours |

## Deployment

```bash
anchor build
solana program deploy target/deploy/peak.so --program-id target/deploy/peak-keypair.json -u devnet
npm run setup        # mint, init_config, list markets, fund keepers and faucet, seed liquidity

PEAK_HOST=root@<host> PEAK_RPC=<rpc-url> PEAK_API_PORT=8799 PEAK_FAUCET_PORT=8792 deploy/keeper-vps.sh
PEAK_HOST=root@<host> PEAK_SITE_HOST=<hostname> deploy/site-vps.sh
(cd app && npm run build) && cd web && npx vercel deploy --prod --yes
```

The keeper, API and faucet run under pm2. The API and faucet bind to `127.0.0.1` behind Caddy. Vercel serves `web/` and rewrites `/api/*` to the backend. Every devnet address and setup transaction is recorded in [`deploy/devnet.json`](deploy/devnet.json). See [`deploy/README.md`](deploy/README.md) for details.

| Devnet | Address |
|---|---|
| Program | [`4yVXJzrZXAGSrY5ix15JLMP1H6vC5BYuCJv6f95ywv4F`](https://explorer.solana.com/address/4yVXJzrZXAGSrY5ix15JLMP1H6vC5BYuCJv6f95ywv4F?cluster=devnet) |
| Test USDC mint | [`6BbCAe14BaykuN86UAomk6YkwqcUS5ZCi1EYfUQqRHsR`](https://explorer.solana.com/address/6BbCAe14BaykuN86UAomk6YkwqcUS5ZCi1EYfUQqRHsR?cluster=devnet) |

## Testing

```bash
npm test                              # keeper, API, faucet, verify and live Steam tests
cd app && npm test                    # console unit tests
anchor build && cargo test -p peak    # program rules in LiteSVM
```

| Suite | Location | Tests |
|---|---|---|
| Program rules | `programs/peak/tests/rules.rs` | 32 |
| Read API | `keeper/test/api.test.mjs` | 21 |
| Faucet | `keeper/test/faucet.test.mjs` | 12 |
| Live Steam services | `keeper/test/live.test.mjs` | 10 |
| Event pause rule | `keeper/test/events.test.mjs` | 9 |
| Static server | `keeper/test/serve.test.mjs` | 9 |
| Index, breaker, listing | `keeper/test/index.test.mjs` | 7 |
| Keeper sources and audit | `keeper/test/sources.test.mjs` | 7 |
| Money math port | `keeper/test/math.test.mjs` | 6 |
| Keyless verify | `keeper/test/verify.test.mjs` | 6 |
| Keeper log reader | `keeper/test/logfile.test.mjs` | 3 |
| Console | `app/test/` | 11 |
| **Total** | | **133** |

CI runs the keeper, program and console suites on every push. The live Steam tests run in a separate step, so an upstream outage does not mask other failures. Each program rule test is named for the behaviour it guards. Some examples:

| Abuse | Test |
|---|---|
| A stranger posts a count | `a_keeper_cannot_vote_twice_or_be_a_stranger` |
| One keeper lies | `a_lying_keeper_is_outvoted_by_the_median` |
| Trading a sample you can predict | `an_order_fills_at_the_next_hours_price_not_the_one_the_trader_saw` |
| Riding a visible trend | `riding_a_trend_anyone_can_see_earns_about_nothing` |
| A one-hour bot spike | `a_one_hour_spike_is_held_and_blocks_trading_until_the_next_hour_settles_it` |
| Liquidating a healthy position | `a_healthy_position_cannot_be_liquidated` |
| An LP leaving ahead of a loss | `an_lp_cannot_leave_ahead_of_a_loss_the_pool_already_carries` |
| One keeper pausing a market | `one_keeper_alone_cannot_pause_a_market` |

## Security

[docs/SECURITY.md](docs/SECURITY.md) covers key custody, the powers of each key, every faucet and API abuse path, and the changes required before mainnet. The key points:

- The admin key is the program's upgrade authority, which makes it the largest trust assumption.
- A single stolen keeper key cannot move the index or pause a market. Both need a quorum.
- The faucet holds only the test mint's authority, so the admin key never sits on the server.
- The program has not been externally audited.

To report a vulnerability, open a private security advisory on this repository.

## Known limitations

- **Keeper operators.** The quorum is enforced on chain, but all three keeper keys are currently run by one operator. `npm run verify` lets anyone audit their output.
- **Single upstream.** All three count sources are Steam services, and event detection reads one Steam store endpoint.
- **Publisher foresight.** A studio knows its own sale dates before the store shows them. Only the open-interest cap bounds that.
- **Devnet warm-up.** Devnet opens a market after 6 hourly samples instead of 24, so a young index still carries part of the daily cycle.
- **LP pricing.** Skew funding owed to the pool is not yet counted in the LP share price, which slightly favours existing LPs.

## Project structure

```
programs/peak/        on-chain program (Anchor) and its rule tests
keeper/src/           keepers, Steam readers, index and event logic, read API, faucet
keeper/test/          keeper, API, faucet and live-source tests
app/                  trading console (Vite, React 19, Tailwind v4)
scripts/              setup, CLI trading, keyless verify, local static server
experiments/          measurement and drift-funding replay on real Steam data
deploy/               cluster parameters, devnet addresses, server and proxy scripts
web/                  static site served by Vercel; the console builds into web/app
docs/                 design, security, evidence, build log
```

## Documentation

| Document | Contents |
|---|---|
| [DESIGN.md](docs/DESIGN.md) | rules, roles, services and threat model |
| [SECURITY.md](docs/SECURITY.md) | keys, powers, abuse paths, before-mainnet checklist |
| [EVIDENCE.md](docs/EVIDENCE.md) | measurements with sources, and every devnet transaction |
| [BUILD.md](docs/BUILD.md) | what shipped, and the acceptance line for each step |
| [PITCH.md](docs/PITCH.md) | product overview |

## License

[MIT](LICENSE). The UI primitives in `app/src/components/ui/` carry their own MIT licence.
