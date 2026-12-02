<div align="center">

# YESNO

### The prediction tab you own. One script tag, your markets, 1% of every trade, and no server between your visitors and the chain.

[![Stage](https://img.shields.io/badge/stage-design%20%2B%20chain%20checks-f59e0b)](#live-status)
[![Checks](https://img.shields.io/badge/day--one%20checks-5%20passing-2ecc71)](#-run-the-day-one-checks)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow)](LICENSE)
![Stack](https://img.shields.io/badge/Solana%20·%20pm--AMM%20·%20Pyth%20·%20TypeScript-14151a)

[![Run the checks](https://img.shields.io/badge/▶-run%20the%20checks-2563eb)](#-run-the-day-one-checks)
[![Status table](https://img.shields.io/badge/honesty-status%20table-6b7280)](#whats-real-vs-pending--the-honesty-table)
[![Pitch](https://img.shields.io/badge/docs-final%20pitch-111827)](docs/PITCH.md)
[![Evidence](https://img.shields.io/badge/docs-evidence-111827)](docs/EVIDENCE.md)

</div>

> **Status: design stage.** The tag, console, resolver, traction board and demo sites are not built yet. What is real today is the chain they run on: five read-only checks against devnet and mainnet pass, and their output is pasted below. Every other row says plainly that it is pending.

A wallet, a community site or a trading app pastes one `<script>` tag and its visitors trade a prediction market without leaving the page. The markets are the host's own, created from the host's wallet on a public on-chain market program. The host never signs a provider contract, never gets an API key that can be revoked and never joins an allowlist. The program credits the market creator half of its 2% swap fee inside every trade, so the host's 1% is a transfer the chain makes, not a payout someone has to approve. A host with no capital can let its readers seed the market instead. Price markets settle from the Pyth SOL/USD account, and the tag shows the exact reading it settled on.

```
rented markets  = their API, their terms, their payout schedule; gone the day a link upstream breaks
yesno markets   = your wallet created them; the program pays you per trade; the tag talks only to the chain
```

## Live status

Read at devnet slot 528697207 and mainnet slot 476605188.

| Surface | Status | The evidence |
|---|---|---|
| Market program `GV1FMG…N16y` on devnet | Live, executable | `experiments/chain.test.mjs`, devnet slot 528697199 |
| Same program ID on mainnet | Live, executable | `experiments/chain.test.mjs`, mainnet slot 476605185 |
| Pyth SOL/USD price account on devnet | Live, 15 s old at read | `experiments/chain.test.mjs`, SOL/USD 71.9496 |
| Devnet test USDC mint `3WQ8…MEWZ` | Live, 6 decimals | `experiments/chain.test.mjs` |
| Creator fee lands in the host wallet | **Pending**: the first build step | no transaction yet |
| Crowd-seeded launch (commitment vault) | **Pending** | no transaction yet |
| The tag | **Not built** | nothing yet |
| Host console | **Not built** | nothing yet |
| Pyth resolver + settlement receipt | **Not built** | nothing yet |
| Traction board | **Not built** | nothing yet |
| Two demo host sites | **Not built** | nothing yet |

## The 20-second pitch

Apps that offer a prediction tab today mostly rent it: they show a provider's markets on the provider's terms. This year one large Solana wallet paused new buys the day its provider lost access upstream, and another replaced its market source in July, only for the new source to announce a move to a different chain about a week after launching inside it ([evidence](docs/EVIDENCE.md)). Elsewhere, the models that pay a frontend per trade do it on markets the frontend cannot create, and the widgets publishers can embed today only display odds and send the reader away to trade.

**yesno is the version the host owns.** The host creates the market, or lets its readers seed it. Visitors trade in place, in one tap. The program pays the host per trade. If yesno disappeared tomorrow, every market would keep trading and paying out, because nothing of ours sits in the trade path.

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
npm notice run yesno@0.0.0 test
npm notice run node --test experiments/
  devnet slot 528697199: program executable, upgrade authority ETGKSFc7KMu32foPegEGiqFiDX3B2bPXhiFhvm8K7R6Y
✔ the market program is deployed and executable on devnet (1004.17025ms)
  devnet slot 528697201: SOL/USD 71.9496, 15s old
✔ the SOL/USD price account on devnet is fresh and is the SOL/USD feed (87.684292ms)
  mainnet slot 476605185: program executable, upgrade authority 2TBg1fasPKnBczbtJpvD6LmEUxNnCoigTDQHB3VnUpv7
✔ the market program is deployed and executable on mainnet (1195.742834ms)
  mainnet slot 476605188: SOL/USD 71.9359, 10s old
✔ the SOL/USD price account on mainnet is fresh and is the SOL/USD feed (99.988834ms)
  devnet slot 528697207: test USDC supply 2934455000000
✔ the devnet test USDC mint exists with 6 decimals (99.252375ms)
ℹ tests 5
ℹ suites 0
ℹ pass 5
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 2534.649334
```

Public RPCs rate-limit. Set `DEVNET_RPC_URL` / `MAINNET_RPC_URL` to use your own. What each check proves is in [experiments/README.md](experiments/README.md).

## What yesno is NOT

- **Not a new market engine.** It writes no on-chain code. The AMM, the outcome tokens, the commitment vaults and the fee split belong to the market program. yesno is the hosting kit around them: tag, console, resolver, traction board.
- **Not an aggregator.** Serving another platform's markets to apps is an existing product, and it keeps the dependency this one removes.
- **Not an odds display.** Embeddable widgets that show live odds and link out already exist. The yesno tag trades.
- **Not a white-label venue.** There is no operator licence, no custody and no yesno account. The host's wallet is the account.
- **Not trustless settlement for every market.** Price markets are settled by a resolver that reads Pyth but signs with the host's key. Custom questions are settled by the host. The tag says which applies, on every market.

## The problem I set out to solve

A prediction tab is a feature people come back to daily, and most apps that offer one do not own a single market behind it. The chain of dependencies runs app → provider → upstream venue, and any link can be cut for reasons the app never sees. When it is, the app has nothing of its own to fall back on, and its users are told to close their positions.

The models that would let an app own the tab each leave out a piece. Embedding a venue's odds gives you a picture and an outbound link. Joining a venue's affiliate layer pays you per trade, but you can only list the markets it curates. Licensing a white-label venue gives you your own markets, but you pay for a whole platform and run custody. Running your own newsroom venue works if you are the newsroom.

yesno puts those pieces together for anyone with a web page: markets you create, traded on your page, paid to you per trade by the program, with no capital required if your readers seed it.

## What I am building

| Piece | What it does |
|---|---|
| The tag | One static `<script>` with a `data-market` (or `data-vault`) address. Shows price, Buy YES / Buy NO, the visitor's position and claim. Pins the program ID and shows the market address it trades against. Self-hostable: copy the file and it still works. |
| Visitor wallet | A burner keypair in the browser, funded by the devnet faucet, so the first tap trades. A connected wallet is the mainnet path. |
| Host console | Two templates (Pyth price market, custom question) and two liquidity modes (host-seeded, crowd-seeded). Creates the market from the host's wallet and prints the tag. |
| Crowd-seeded mode | The host opens a commitment vault instead of funding a pool. Readers commit YES or NO during a short window; if the target is met, the market launches at the crowd's odds with the crowd's pot as liquidity, and committers become its LPs. |
| Resolver + receipt | After a price market's end time, reads the Pyth SOL/USD account, resolves with the host's key, and records the account, publish time, price and strike. The tag shows that receipt; a public script re-checks it. |
| Site attribution | Each trade carries a memo naming the embedding site, so one market embedded on two sites is counted per site, on-chain. |
| Traction board | Per site and per market, read from the chain: unique traders, trades, volume, creator fees. |
| Two demo sites | A community page and a wallet-style page, each running the same tag. |

## Architecture

```mermaid
flowchart TB
  subgraph host["Host's site"]
    direction LR
    tag["yesno tag<br/>static file · price · buy · claim"]
    burner["burner wallet<br/>browser keypair"]
  end
  subgraph ops["Host's tools"]
    direction LR
    console["console<br/>create market or vault"]
    resolver["resolver<br/>reads Pyth · writes receipt"]
    board["traction board<br/>reads chain"]
  end
  subgraph chain["Solana"]
    direction LR
    amm["market program<br/>markets · vaults · fee split"]
    pyth["Pyth SOL/USD<br/>price update account"]
    fee["host USDC account<br/>creator fee"]
  end
  tag -->|swap + site memo / commit / claim| amm
  burner -.signs.-> tag
  console -->|create market or vault| amm
  resolver -->|read price| pyth
  resolver -->|resolve after end| amm
  amm -->|1% of each USDC leg| fee
  board -->|read trades + fees| amm
```

The tag talks to a public RPC and nothing else: there is no yesno server in a visitor's trade, commit or claim. The host's key signs exactly two things, market creation and resolution. The only server yesno runs is the resolver, and it only matters for price markets.

## The market loop, step by step

1. **Create.** The host picks a template and a liquidity mode. Host-seeded: one transaction from the host's wallet creates the market and its pool. Crowd-seeded: one transaction opens a commitment vault with a commit window and a minimum total.
2. **Embed.** The console prints the tag with the market or vault address. The host pastes it into any page.
3. **Seed (crowd mode only).** Visitors commit YES or NO from the tag. When the window closes with the target met, anyone can launch the market; the commit split sets the opening price.
4. **Trade.** A visitor taps Buy YES. The tag builds a USDC→YES swap with a memo naming the site. The program takes 2% of the USDC leg and credits half to the market creator in the same transaction.
5. **Settle.** After the end time the resolver reads the Pyth SOL/USD account, compares it with the strike, resolves with the host's key and records the receipt. Custom questions are resolved by the host, and the tag says so.
6. **Claim.** The tag switches to a claim button for winners.

## Where the guarantee is enforced

| Guarantee | Where it is enforced | The check that covers it |
|---|---|---|
| The program exists and runs on both clusters | the deployed program | `the market program is deployed and executable on devnet`, `the market program is deployed and executable on mainnet` |
| Settlement reads the real SOL/USD feed, not a copy | Pyth receiver-owned account, feed ID compared | `the SOL/USD price account on devnet is fresh and is the SOL/USD feed` |
| The creator is paid 1% of each USDC leg | the program's swap instruction (the creator half cannot be skipped by the swapper) | planned: a devnet swap with the creator account read before and after |
| No early settlement | the program refuses resolve before expiry | planned: an early resolve attempt must be refused |
| A crowd-seeded market only launches with its target met | the program's vault launch | planned: a launch below the minimum must be refused |
| A price market resolves to the side Pyth shows | resolver logic + public re-check script | planned: resolver test against recorded price accounts |
| The tag needs no yesno server | the tag's network calls | planned: the tag runs from a copied file against a public RPC with our hosts unreachable |

## Who controls what

| Party | What it can do | What it cannot do |
|---|---|---|
| Visitor | Commit, swap, claim, sell its own position | Touch the pool, the fee or the outcome |
| Host (market creator key) | Create markets and vaults, resolve its own markets after their end time | Resolve before expiry; move a visitor's tokens; stop a visitor from trading or claiming |
| yesno (this repo) | Nothing on-chain. Publishes the tag file and the tools | Switch off, pause or redirect any market |
| Program upgrade authority | Upgrade the market program (devnet `ETGK…7R6Y`, mainnet `2TBg…Upv7`) | (an upgrade can change any rule above) |

The last row is the one honest limit on "nobody upstream can switch it off". No provider, API key, allowlist or yesno server sits in the path. The market program itself is upgradeable, and the checks print its upgrade authority on every run.

## What's real vs pending — the honesty table

| Item | Status | Proof or gap |
|---|---|---|
| Market program on devnet and mainnet | Real | `experiments/chain.test.mjs` |
| Pyth SOL/USD account readable on devnet | Real | `experiments/chain.test.mjs` |
| 1% creator fee arriving on a real swap | Pending | read from the program's published interface, not yet observed by me |
| Who receives the creator fee on a crowd-seeded market | **Unknown** | on the program's other vault type the launched market's authority is the vault, not the person who opened it; if that holds here, crowd mode pays its LPs and not the host. Build step 2 settles it |
| Tag, console, resolver, traction board, demo sites | Not built | [Build plan](#build-plan) |
| Automatic settlement of price markets | Pending, and keyed | automation of the host's own decision, not a trustless oracle |
| Mainnet use | Not attempted | devnet only; the same program ID runs on mainnet |
| Real third-party sites embedding the tag | None | the demo sites will be ours |

## Attack → test

| The abuse | The test that answers it |
|---|---|
| Resolver settles before the end time | planned: early resolve refused by the program |
| Resolver reads a stale or wrong price account | planned: resolver rejects a feed ID other than SOL/USD, or a publish time older than a set bound |
| Host page tampers with the tag to trade elsewhere | planned: the tag pins the program ID and displays the market address |
| A swapper skips the creator's half of the fee | planned: a swap without the creator account is refused (the program's published change log says it checks this) |
| A site inflates its traction with self-trades | planned: the board shows unique traders and volume, not just trade count, and flags wallets funded from the same source |
| Visitor double-claims | planned: second claim refused by the program |

## Limitations

- Host-seeded markets need the host's capital. Crowd-seeded markets need enough readers to hit the target, and may pay the fee to those readers rather than the host (see the honesty table).
- Custom questions settle by the host's word. Only price markets have a resolver, and it holds the host's key.
- The market program is upgradeable by its authority; yesno inherits that trust.
- Burner wallets are a devnet convenience; their keys live in the browser.
- Getting real third-party sites to embed the tag is outreach, not code.

## Build plan

| Step | Ships | Accepted when |
|---|---|---|
| 1 | Quickstart market | a 10-minute devnet market is created and one swap credits the creator account; tx links recorded |
| 2 | Crowd-mode probe | a commitment vault launches on devnet; the launched market's authority and fee recipient are recorded |
| 3 | The tag | price, Buy YES/NO, position and claim against a live market, from a copied static file |
| 4 | Host console | both templates and the host-seeded mode create a market and print a working tag; crowd mode if step 2 passed |
| 5 | Resolver + receipt | a price market resolves from Pyth after its end time with a receipt the re-check script confirms; an early attempt is refused |
| 6 | Demo sites + traction board | two deployed pages run the same tag; the board shows per-site traders, trades, volume and fees from memos |
| 7 | Full run | 15-minute markets end to end on desktop and mobile |

## Tech stack

Solana devnet · the pm-AMM market program (`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`) and its TypeScript SDK · commitment vaults · Pyth price update accounts · the SPL Memo program · TypeScript · Node `node:test` for the checks.

## Documentation

| File | What it holds |
|---|---|
| [docs/PITCH.md](docs/PITCH.md) | The final pitch: landscape, what changed after research, mechanism, why Solana, why this market engine, demo, risks |
| [docs/EVIDENCE.md](docs/EVIDENCE.md) | Every outside fact with its source link, including the cross-chain neighbours |
| [experiments/README.md](experiments/README.md) | What each chain check proves |

## License

MIT. See [LICENSE](LICENSE).
