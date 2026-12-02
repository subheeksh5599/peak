<div align="center">

# YESNO

### Your own prediction markets on any site, from one script tag. You keep 1% of every trade.

[![Stage](https://img.shields.io/badge/stage-design%20%2B%20chain%20checks-f59e0b)](#live-status)
[![Checks](https://img.shields.io/badge/day--one%20checks-5%20passing-2ecc71)](#-run-the-day-one-checks)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow)](LICENSE)
![Stack](https://img.shields.io/badge/Solana%20·%20pm--AMM%20·%20Pyth%20·%20TypeScript-14151a)

[![Run the checks](https://img.shields.io/badge/▶-run%20the%20checks-2563eb)](#-run-the-day-one-checks)
[![Status table](https://img.shields.io/badge/honesty-status%20table-6b7280)](#whats-real-vs-pending--the-honesty-table)
[![Pitch](https://img.shields.io/badge/docs-full%20pitch-111827)](docs/PITCH.md)
[![Evidence](https://img.shields.io/badge/docs-evidence-111827)](docs/EVIDENCE.md)

</div>

> **Status: design stage.** The widget, console, resolver and demo sites are not built yet. What is real today is the chain they will run on: five read-only checks against devnet and mainnet pass, and their output is pasted below. Every other row in this file says plainly that it is pending.

A wallet, a community site or a trading app pastes one `<script>` tag and gets a prediction market its visitors can trade in one tap. The markets are the host's own: created from the host's wallet on a public on-chain market program, so there is no provider contract to lose, no API key to revoke and no allowlist to fall off. The program pays the market creator half of its 2% swap fee on every trade, which makes the host's 1% a transfer the chain does, not an invoice someone has to honour. Price markets settle from the Pyth SOL/USD account on-chain.

```
borrowed markets  = someone else's API, someone else's terms, gone overnight
your markets      = your wallet created them; the program pays you 1% of every USDC leg
```

## Live status

Read at devnet slot 528694449 and mainnet slot 476602092.

| Surface | Status | The evidence |
|---|---|---|
| Market program `GV1FMG…N16y` on devnet | Live, executable | `experiments/chain.test.mjs`, devnet slot 528694432 |
| Same program ID on mainnet | Live, executable | `experiments/chain.test.mjs`, mainnet slot 476602080 |
| Pyth SOL/USD price account on devnet | Live, 22 s old at read | `experiments/chain.test.mjs`, SOL/USD 71.9618 |
| Devnet test USDC mint `3WQ8…MEWZ` | Live, 6 decimals | `experiments/chain.test.mjs` |
| Creator fee lands in the host wallet | **Pending**: the first build step | no transaction yet |
| Widget (`<script>` tag) | **Not built** | nothing yet |
| Host console | **Not built** | nothing yet |
| Pyth resolver | **Not built** | nothing yet |
| Two demo host sites | **Not built** | nothing yet |
| On-chain fee dashboard | **Not built** | nothing yet |

## The 20-second pitch

Apps that show prediction markets today mostly rent them: a provider's API, under the provider's terms. When the upstream platform cuts the provider off, the app's prediction tab goes dark the same afternoon and users are told to close their positions. That has already happened to a large wallet this year ([evidence](docs/EVIDENCE.md)).

**yesno makes the markets the host's own.** One tag shows the price, Buy YES / Buy NO, the visitor's position and a claim button. The host creates markets from a small console, puts up the starting liquidity, and earns 1% of every trade, paid by the program itself. Nothing between the host and the chain can switch the markets off.

## Table of contents

- [Live status](#live-status)
- [The 20-second pitch](#the-20-second-pitch)
- [▶ Run the day-one checks](#-run-the-day-one-checks)
- [What yesno is NOT](#what-yesno-is-not)
- [The problem I set out to solve](#the-problem-i-set-out-to-solve)
- [What I am building](#what-i-am-building)
- [Architecture](#architecture)
- [The market loop, step by step](#the-market-loop-step-by-step)
- [Where the guarantee is enforced](#where-the-guarantee-is-enforced)
- [Who controls what](#who-controls-what)
- [What's real vs pending — the honesty table](#whats-real-vs-pending--the-honesty-table)
- [Attack → test](#attack--test)
- [Limitations](#limitations)
- [Build plan](#build-plan)
- [Tech stack](#tech-stack)
- [Documentation](#documentation)
- [License](#license)

## ▶ Run the day-one checks

Keyless and read-only. Node 20 or later, no install step.

```
$ npm test

> yesno@0.0.0 test
> node --test experiments/

  devnet slot 528694432: program executable, upgrade authority ETGKSFc7KMu32foPegEGiqFiDX3B2bPXhiFhvm8K7R6Y
✔ the market program is deployed and executable on devnet (1045.301209ms)
  devnet slot 528694436: SOL/USD 71.9618, 22s old
✔ the SOL/USD price account on devnet is fresh and is the SOL/USD feed (94.718583ms)
  mainnet slot 476602080: program executable, upgrade authority 2TBg1fasPKnBczbtJpvD6LmEUxNnCoigTDQHB3VnUpv7
✔ the market program is deployed and executable on mainnet (2865.111666ms)
  mainnet slot 476602092: SOL/USD 71.9269, 34s old
✔ the SOL/USD price account on mainnet is fresh and is the SOL/USD feed (228.414958ms)
  devnet slot 528694449: test USDC supply 2928455000000
✔ the devnet test USDC mint exists with 6 decimals (101.129833ms)
ℹ tests 5
ℹ suites 0
ℹ pass 5
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 4389.226
```

Public RPCs rate-limit. Set `DEVNET_RPC_URL` / `MAINNET_RPC_URL` to use your own. What each check proves is in [experiments/README.md](experiments/README.md).

## What yesno is NOT

- **Not a new market engine.** It writes no on-chain code. The AMM, the outcome tokens and the fee split are the market program's; yesno is the hosting kit around them: tag, console, resolver, dashboard.
- **Not an aggregator.** Aggregators already serve other platforms' markets to apps. That is a fine product with the dependency this one exists to remove. yesno serves markets the host created.
- **Not trustless settlement for every market.** Only Pyth price markets settle without a human choosing the side, and even those are signed by the host's resolver key (see [Who controls what](#who-controls-what)). Custom questions are settled by the host.
- **Not free liquidity.** The host funds each market's starting pool.

## The problem I set out to solve

A prediction tab is a feature people use daily, and most apps that offer one do not own a single market behind it. They hold a provider integration, and the provider holds access to an upstream platform. Each link can be cut for business reasons the app never sees: in one documented case the upstream restricted the provider's API, and the wallet disabled new buys at once and asked users to close open positions. The app had no market of its own to fall back to. The revenue side is just as borrowed: a fee share on someone else's markets runs on that platform's program terms.

## What I am building

| Piece | What it does |
|---|---|
| The tag | One `<script>` with a `data-market` address. Renders price, Buy YES / Buy NO, position, claim. Works on any page, sized for mobile. |
| Visitor wallet | A burner keypair in the browser, funded from the devnet faucet, so a visitor trades on first tap. A connected wallet is the mainnet path. |
| Host console | Two templates: **Pyth price market** ("SOL above $X at time T?") and **custom question**. Creates the market and pool from the host's wallet in one transaction, then prints the tag to paste. |
| Resolver | After a price market's end time, reads the Pyth SOL/USD account and resolves YES or NO with the host's key. |
| Fee dashboard | Reads the host's USDC fee account on-chain and lists the swap fees credited per market. |
| Two demo sites | A community page and a wallet-style page, each using the same tag on the same market. |

## Architecture

```mermaid
flowchart TB
  subgraph host["Host's site"]
    direction LR
    tag["yesno tag<br/>price · buy · position · claim"]
    burner["burner wallet<br/>browser keypair"]
  end
  subgraph ops["Host's tools"]
    direction LR
    console["console<br/>create market + pool"]
    resolver["resolver<br/>reads Pyth, resolves"]
    dash["fee dashboard<br/>reads fee account"]
  end
  subgraph chain["Solana"]
    direction LR
    amm["market program<br/>GV1FMG…N16y"]
    pyth["Pyth SOL/USD<br/>price update account"]
    fee["host USDC account<br/>creator fee"]
  end
  tag -->|swap / claim| amm
  burner -.signs.-> tag
  console -->|create market| amm
  resolver -->|read price| pyth
  resolver -->|resolve after end| amm
  amm -->|1% of each USDC leg| fee
  dash -->|read| fee
```

Visitors only ever send swap and claim transactions to the market program, signed in their own browser. The host's key signs exactly two things, market creation and resolution, and the fee moves from the program to the host's account inside each visitor's swap.

## The market loop, step by step

1. **Create.** The host picks a template in the console. A price market sets the strike, the end time and the starting price; the host's wallet signs one transaction that creates the market and seeds its pool. The host's wallet becomes the market's creator.
2. **Embed.** The console prints the tag with the market's address. The host pastes it into any page.
3. **Trade.** A visitor taps Buy YES. The tag builds a USDC→YES swap; the program takes 2% of the USDC leg and credits half of it to the creator's USDC account in the same transaction.
4. **Settle.** After the end time the resolver reads the Pyth SOL/USD account, compares it with the strike and calls the program's resolve instruction with the host's key. Custom questions are resolved by the host from the console.
5. **Claim.** The visitor's tag switches to a claim button and pays out the winning side.

## Where the guarantee is enforced

| Guarantee | Where it is enforced | The check that covers it |
|---|---|---|
| The program exists and runs on both clusters | the deployed program | `the market program is deployed and executable on devnet`, `the market program is deployed and executable on mainnet` |
| Settlement reads the real SOL/USD feed, not a copy | the Pyth receiver-owned account, feed ID compared | `the SOL/USD price account on devnet is fresh and is the SOL/USD feed` |
| The host is paid 1% of each USDC leg | the program's swap instruction | planned: first build step, a real devnet swap with the creator account's balance read before and after |
| The resolver will not settle early | the program refuses resolve before expiry | planned: a resolve attempt before the end time must be refused |
| A price market resolves to the side Pyth shows | resolver logic | planned: resolver unit test against recorded price accounts |

## Who controls what

| Party | What it can do | What it cannot do |
|---|---|---|
| Visitor | Swap, claim, hold or sell its own position | Touch the pool, the fee or the outcome |
| Host (market creator key) | Create markets, resolve them after their end time, receive the creator fee | Resolve before expiry; move a visitor's tokens |
| Program upgrade authority | Upgrade the market program (devnet `ETGK…7R6Y`, mainnet `2TBg…Upv7`) | (an upgrade can change any rule above) |

This last row is the one honest limit on "nobody upstream can switch it off". There is no provider, API key or allowlist in the path, but the market program is upgradeable, and its upgrade authority is the one lever left upstream. The checks print it on every run.

## What's real vs pending — the honesty table

| Item | Status | Proof or gap |
|---|---|---|
| Market program on devnet and mainnet | Real | `experiments/chain.test.mjs` |
| Pyth SOL/USD account readable on devnet | Real | `experiments/chain.test.mjs` |
| 1% creator fee arriving on a real swap | Pending | read from the program's published interface, not yet observed by me |
| Widget, console, resolver, dashboard, demo sites | Not built | [Build plan](#build-plan) |
| Automatic settlement of price markets | Pending, and keyed | the resolver signs with the host key; it is automation, not a trustless oracle |
| Mainnet use | Not attempted | devnet only; the same program ID runs on mainnet |
| Real third-party sites embedding the tag | None | the demo sites will be ours |

## Attack → test

| The abuse | The test that answers it |
|---|---|
| Resolver settles before the end time to front-run | planned: early resolve is refused by the program |
| Resolver reads a stale or wrong price account | planned: resolver rejects a price account whose feed ID is not SOL/USD or whose publish time is older than a set bound |
| Host page tampers with the tag to send swaps elsewhere | planned: the tag pins the program ID and shows the market address it is trading against |
| Visitor double-claims | planned: second claim is refused by the program |

## Limitations

- Hosts fund the starting liquidity of every market.
- Custom questions settle by the host's word. Only price markets have a resolver, and it holds the host's key.
- The market program is upgradeable by its authority; yesno inherits that trust.
- Burner wallets are a devnet convenience. A burner's key lives in the browser and is lost with it.
- Getting real third-party sites to embed the tag is outreach, not code.

## Build plan

| Step | Ships | Accepted when |
|---|---|---|
| 1 | Quickstart market | a 10-minute devnet market is created and one swap credits the creator account; tx links recorded |
| 2 | The tag | one `<script>` renders price, Buy YES/NO, position and claim against a live market |
| 3 | Host console | both templates create a market and print a working tag |
| 4 | Resolver | a price market resolves from the Pyth account after its end time, and an early attempt is refused |
| 5 | Demo sites + dashboard | two deployed pages run the same tag; the dashboard shows the fee from step 3's trades |
| 6 | Full run | 15-minute markets end to end, create → trade → settle → claim, on desktop and mobile |

## Tech stack

Solana devnet · the pm-AMM market program (`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`) and its TypeScript SDK · Pyth price update accounts · TypeScript · Node `node:test` for the checks.

## Documentation

| File | What it holds |
|---|---|
| [docs/PITCH.md](docs/PITCH.md) | The full pitch: problem, mechanism, why Solana, demo beats, who pays, risks |
| [docs/EVIDENCE.md](docs/EVIDENCE.md) | Every outside fact with its source link |
| [experiments/README.md](experiments/README.md) | What each chain check proves |

## License

MIT. See [LICENSE](LICENSE).
